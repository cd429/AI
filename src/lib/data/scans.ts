import "server-only";
import { withSystem, withUser, type Tx } from "../db";
import { audit } from "../audit";
import type { OrgContext } from "../authz";
import { ArchiveError, DEFAULT_LIMITS, extractArchive, fromFileMap, type ExtractedArchive } from "@/engine/archive";
import { runBlueprint, ENGINE_VERSION } from "@/engine/blueprint";
import { compareBlueprints } from "@/engine/delta";
import { evaluateRisks } from "@/engine/risk";
import type { Blueprint } from "@/engine/types";
import { listOwnership } from "./apps";

export class ScanError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "ScanError";
  }
}

/** Upload limit enforced before analysis. Vercel functions accept ~4.5 MB request bodies. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export async function scansThisMonth(tx: Tx, orgId: string): Promise<number> {
  const { rows } = await tx.query(
    "select count(*)::int as n from scan_jobs where organization_id = $1 and created_at >= date_trunc('month', now()) and source = 'zip'",
    [orgId],
  );
  return rows[0].n;
}

async function featureEnabled(key: string): Promise<boolean> {
  const { rows } = await withSystem((tx) => tx.query("select enabled from feature_flags where key = $1", [key]));
  return rows[0]?.enabled ?? false;
}

/** Recompute the risk register for an application from its latest snapshots and records. */
export async function recomputeRisks(tx: Tx, orgId: string, appId: string) {
  const { rows: snaps } = await tx.query(
    "select id, blueprint from repository_snapshots where application_id = $1 order by sequence desc limit 2",
    [appId],
  );
  if (snaps.length === 0) return;
  const { rows: appRows } = await tx.query("select owner_name, production_url from applications where id = $1", [appId]);
  const ownership = await listOwnership(tx, appId);
  const { rows: changeRows } = snaps[1]
    ? await tx.query(
        "select change_key as key, severity, title, category, review_status from application_changes where base_snapshot_id = $1 and target_snapshot_id = $2",
        [snaps[1].id, snaps[0].id],
      )
    : { rows: [] };
  const risks = evaluateRisks({
    blueprint: snaps[0].blueprint as Blueprint,
    previous: (snaps[1]?.blueprint as Blueprint) ?? null,
    application: { ownerName: appRows[0]?.owner_name ?? null, productionUrl: appRows[0]?.production_url ?? null },
    ownership: ownership.map((o) => ({ serviceKey: o.service_key, recoveryNotes: o.recovery_notes, accountOwner: o.account_owner })),
    changes: changeRows.map((c) => ({ key: c.key, severity: c.severity, title: c.title, category: c.category, reviewStatus: c.review_status })),
  });
  const keys = risks.map((r) => r.key);
  for (const r of risks) {
    await tx.query(
      `insert into risk_findings (organization_id, application_id, snapshot_id, rule_id, risk_key, title, description, severity, classification, evidence, recommendation)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       on conflict (application_id, risk_key) do update set
         snapshot_id = excluded.snapshot_id, title = excluded.title, description = excluded.description,
         severity = excluded.severity, classification = excluded.classification, evidence = excluded.evidence,
         recommendation = excluded.recommendation, last_seen_at = now(), updated_at = now(),
         status = case when risk_findings.status = 'resolved' and risk_findings.status_reason like 'No longer detected%' then 'open' else risk_findings.status end,
         resolved_at = case when risk_findings.status = 'resolved' and risk_findings.status_reason like 'No longer detected%' then null else risk_findings.resolved_at end`,
      [orgId, appId, snaps[0].id, r.ruleId, r.key, r.title, r.description, r.severity, r.classification, JSON.stringify(r.evidence.filter(Boolean)), r.recommendation],
    );
  }
  // Rule-generated risks that no longer trigger are resolved automatically (user-reported risks are untouched).
  await tx.query(
    `update risk_findings set status = 'resolved', status_reason = 'No longer detected by NEXAVRYN rules', resolved_at = now(), updated_at = now()
      where application_id = $1 and status = 'open' and classification <> 'user_reported' and not (risk_key = any($2::text[]))`,
    [appId, keys],
  );
}

export interface IngestInput {
  appId: string;
  label: string;
  commitRef?: string | null;
  source: "zip" | "demo";
  bytes?: Uint8Array;
  files?: Record<string, string>;
}

/**
 * Imports a snapshot and runs the full analysis pipeline:
 * extract → NX Blueprint → store snapshot → NX Delta vs previous → NX Risk → notify.
 * Analysis is bounded by archive limits (size, entries, time) so it completes
 * within a single serverless invocation; see ARCHITECTURE.md for the queue plan.
 */
export async function ingestSnapshot(ctx: OrgContext, input: IngestInput) {
  if (await featureEnabled("maintenance_mode")) throw new ScanError("maintenance", "Imports are temporarily paused for maintenance.");
  if (input.source === "zip" && !(await featureEnabled("zip_import"))) throw new ScanError("disabled", "ZIP import is currently disabled.");

  const userId = ctx.user.id;
  const orgId = ctx.org.id;
  const started = Date.now();

  const job = await withUser(userId, async (tx) => {
    const { rows: app } = await tx.query("select id, status from applications where id = $1 and organization_id = $2", [input.appId, orgId]);
    if (!app[0]) throw new ScanError("not_found", "Application not found.");
    if (app[0].status !== "active") throw new ScanError("archived", "This application is archived. Restore it before importing.");
    if (input.source === "zip") {
      const used = await scansThisMonth(tx, orgId);
      if (used >= ctx.plan.limits.scansPerMonth) {
        throw new ScanError("quota", `Your ${ctx.plan.name} plan includes ${ctx.plan.limits.scansPerMonth} scans per month and they have been used.`);
      }
    }
    const { rows } = await tx.query(
      "insert into scan_jobs (organization_id, application_id, source, status, created_by) values ($1,$2,$3,'running',$4) returning id",
      [orgId, input.appId, input.source, userId],
    );
    return rows[0].id as string;
  });

  let archive: ExtractedArchive;
  let blueprint: Blueprint;
  try {
    if (input.source === "zip") {
      if (!input.bytes) throw new ScanError("no_file", "No file was uploaded.");
      if (input.bytes.length > MAX_UPLOAD_BYTES) throw new ScanError("too_large", `The archive is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB. Remove node_modules, build output and large assets, then try again.`);
      archive = extractArchive(input.bytes, { ...DEFAULT_LIMITS, maxArchiveBytes: MAX_UPLOAD_BYTES, timeBudgetMs: 8000 });
    } else {
      archive = fromFileMap(input.files ?? {});
    }
    if (archive.files.size === 0) throw new ScanError("empty", "No analysable files were found in the archive.");
    blueprint = runBlueprint(archive);
  } catch (err) {
    const message = err instanceof ArchiveError || err instanceof ScanError ? err.message : "The archive could not be analysed.";
    await withUser(userId, (tx) =>
      tx.query("update scan_jobs set status = 'failed', error = $2, finished_at = now(), duration_ms = $3 where id = $1", [job, message, Date.now() - started]),
    );
    if (!(err instanceof ArchiveError || err instanceof ScanError)) console.error("scan failed", { job, err: err instanceof Error ? err.message : "unknown" });
    throw err instanceof ScanError ? err : new ScanError(err instanceof ArchiveError ? err.code : "failed", message);
  }

  const result = await withUser(userId, async (tx) => {
    const { rows: prev } = await tx.query("select id, sequence, blueprint from repository_snapshots where application_id = $1 order by sequence desc limit 1", [input.appId]);
    const sequence = (prev[0]?.sequence ?? 0) + 1;
    const { rows } = await tx.query(
      `insert into repository_snapshots (organization_id, application_id, sequence, source, label, commit_ref, archive_sha256, file_count, total_bytes, detector_version, blueprint, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id, created_at`,
      [orgId, input.appId, sequence, input.source, input.label.slice(0, 160), input.commitRef ?? null, blueprint.archive.sha256, blueprint.archive.fileCount, blueprint.archive.totalBytes, ENGINE_VERSION, JSON.stringify(blueprint), userId],
    );
    const snapshotId = rows[0].id as string;
    let changeCount = 0;
    let significant = 0;
    if (prev[0]) {
      const changes = compareBlueprints(prev[0].blueprint as Blueprint, blueprint);
      changeCount = changes.length;
      significant = changes.filter((c) => c.severity === "high" || c.severity === "critical").length;
      for (const c of changes) {
        await tx.query(
          `insert into application_changes (organization_id, application_id, base_snapshot_id, target_snapshot_id, change_key, category, severity, rule_id, title, before_value, after_value, evidence, impact)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict do nothing`,
          [orgId, input.appId, prev[0].id, snapshotId, c.key, c.category, c.severity, c.ruleId, c.title.slice(0, 400), JSON.stringify(c.before), JSON.stringify(c.after), JSON.stringify(c.evidence), c.impact],
        );
      }
    }
    await recomputeRisks(tx, orgId, input.appId);
    await tx.query("update scan_jobs set status = 'succeeded', snapshot_id = $2, finished_at = now(), duration_ms = $3 where id = $1", [job, snapshotId, Date.now() - started]);
    await tx.query("update applications set updated_at = now() where id = $1", [input.appId]);
    await audit(tx, { orgId, actorId: userId, action: "snapshot.imported", targetType: "application", targetId: input.appId, metadata: { snapshotId, source: input.source, files: blueprint.archive.fileCount, changes: changeCount } });
    return { snapshotId, sequence, changeCount, significant };
  });

  // Notifications, snapshot retention: trusted context after authorisation above.
  await withSystem(async (tx) => {
    const { rows: members } = await tx.query("select user_id from organization_members where organization_id = $1", [orgId]);
    const { rows: app } = await tx.query("select name from applications where id = $1", [input.appId]);
    for (const m of members) {
      await tx.query(
        `insert into notifications (organization_id, user_id, kind, title, body, link, dedupe_key) values ($1,$2,'scan.completed',$3,$4,$5,$6) on conflict do nothing`,
        [orgId, m.user_id, `Scan completed: ${app[0].name}`, `Snapshot #${result.sequence} analysed. ${result.changeCount} change(s) detected since the previous snapshot.`, `/app/applications/${input.appId}`, `scan:${result.snapshotId}`],
      );
      if (result.significant > 0) {
        await tx.query(
          `insert into notifications (organization_id, user_id, kind, title, body, link, dedupe_key) values ($1,$2,'changes.significant',$3,$4,$5,$6) on conflict do nothing`,
          [orgId, m.user_id, `${result.significant} high-severity change(s) in ${app[0].name}`, "Review them in Change Intelligence.", `/app/applications/${input.appId}/changes`, `significant:${result.snapshotId}`],
        );
      }
    }
    await tx.query(
      `delete from repository_snapshots where application_id = $1 and id in (
         select id from repository_snapshots where application_id = $1 order by sequence desc offset $2)`,
      [input.appId, ctx.plan.limits.snapshotsRetained],
    );
  });
  return result;
}
