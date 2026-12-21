import { z } from "zod";
import { q, q1 } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { newId, sha256 } from "@/lib/ids";
import { audit } from "@/lib/audit";
import type { RequestContext } from "@/lib/context";
import { makePlan, runLocalSearch, clockFor, eligibility } from "@/modules/search/engine";

export const WatchRule = z.object({
  name: z.string().trim().min(1).max(100),
  query: z.string().trim().min(2).max(300),
  officialOnly: z.boolean().default(false),
  hideUnverified: z.boolean().default(true),
  windowHours: z.number().int().min(1).max(24 * 30).default(24),
  quietHours: z.object({ start: z.number().int().min(0).max(23), end: z.number().int().min(0).max(23) }).nullable().default(null),
  cooldownMinutes: z.number().int().min(0).max(1440).default(60),
  delivery: z.literal("in-app").default("in-app"),
});
export type WatchRule = z.infer<typeof WatchRule>;

async function matches(ctx: RequestContext, rule: WatchRule) {
  const plan = await makePlan(ctx, rule.query, { sourceTypes: rule.officialOnly ? ["official"] : [], excludeUnverified: rule.hideUnverified });
  if (plan.intent === "restricted") throw new AppError("policy_denied", "Watch rules are for public topics and areas, never for following a person.");
  if (plan.clarification) throw new AppError("validation_failed", plan.clarification);
  const now = clockFor(ctx);
  plan.since = new Date(now.getTime() - rule.windowHours * 3600_000).toISOString();
  plan.until = now.toISOString();
  const elig = (await eligibility(ctx, plan)).filter((e) => e.eligible).map((e) => e.sourceId);
  const { rows, why } = await runLocalSearch(ctx, plan, elig);
  // One alert per event (not per syndicated copy); ungrouped records alert individually.
  const recIds = rows.filter((r) => r.record_status === "current").map((r) => r.id);
  const evs = recIds.length ? await q<{ record_id: string; event_id: string; version: number; title: string }>(`SELECT ee.record_id, e.id AS event_id, e.version, e.title FROM event_evidence ee JOIN events e ON e.id = ee.event_id WHERE ee.record_id = ANY($1)`, [recIds]) : [];
  const out = new Map<string, { eventId: string | null; recordId: string; title: string; why: string; version: number }>();
  for (const r of rows.filter((x) => x.record_status === "current")) {
    const ev = evs.find((e) => e.record_id === r.id);
    const key = ev ? `event:${ev.event_id}` : r.syndication_group ? `synd:${r.syndication_group}` : `record:${r.id}`;
    if (!out.has(key)) out.set(key, { eventId: ev?.event_id ?? null, recordId: r.id, title: ev?.title ?? r.title, why: (why.get(r.id) ?? []).join(" · ") || "Matched rule", version: ev?.version ?? 1 });
  }
  return { plan, items: [...out.entries()].map(([k, v]) => ({ key: k, ...v })) };
}

/** Preview is read-only: it creates nothing and sends nothing. */
export async function previewRule(ctx: RequestContext, rule: WatchRule) {
  const m = await matches(ctx, rule);
  return { wouldMatch: m.items.length, items: m.items.slice(0, 20), window: { since: m.plan.since, until: m.plan.until }, note: "Preview only — no rule was saved and no alert was created." };
}

export async function createRule(ctx: RequestContext, rule: WatchRule, idempotencyKey: string) {
  const key = `${ctx.workspaceId}:${idempotencyKey}`;
  const existing = await q1<{ id: string }>(`SELECT id FROM watch_rules WHERE idempotency_key = $1`, [key]);
  if (existing) return { id: existing.id, created: false };
  await matches(ctx, rule); // validates scope/policy
  const id = newId("wr");
  await q(`INSERT INTO watch_rules (id, workspace_id, idempotency_key, name, rule, status) VALUES ($1,$2,$3,$4,$5,'active')`, [id, ctx.workspaceId, key, rule.name, JSON.stringify(rule)]);
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "watch.create", targetType: "watch_rule", targetId: id, result: "active", mode: ctx.mode });
  return { id, created: true };
}

function inQuiet(rule: WatchRule, now: Date, tz: string) {
  if (!rule.quietHours) return false;
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(now));
  const { start, end } = rule.quietHours;
  return start <= end ? h >= start && h < end : h >= start || h < end;
}

/**
 * Evaluate active rules. Dedup key = rule + event + event version, so retries and syndicated copies never double-alert;
 * a correction (event version bump) creates one new "updated" alert. Quiet hours defer (no alert, evaluated later).
 */
export async function evaluateRules(ctx: RequestContext, tz = "UTC") {
  const rules = await q<{ id: string; rule: WatchRule; status: string }>(`SELECT id, rule, status FROM watch_rules WHERE workspace_id = $1 AND status = 'active'`, [ctx.workspaceId]);
  let created = 0;
  for (const r of rules) {
    const rule = WatchRule.parse(r.rule);
    if (inQuiet(rule, new Date(), tz)) continue;
    const m = await matches(ctx, rule);
    for (const it of m.items) {
      const dedup = sha256(`${r.id}|${it.key}|v${it.version}`);
      const prior = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM alerts WHERE rule_id = $1 AND (event_id = $2 OR record_id = $3)`, [r.id, it.eventId, it.recordId]);
      const res = await q(
        `INSERT INTO alerts (id, workspace_id, rule_id, dedup_key, event_id, record_id, why) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (dedup_key) DO NOTHING RETURNING id`,
        [newId("alr"), ctx.workspaceId, r.id, dedup, it.eventId, it.recordId, `${(prior?.n ?? 0) > 0 ? "Updated: " : ""}${it.why}`.slice(0, 300)],
      );
      created += res.length;
    }
    await q(`UPDATE watch_rules SET last_evaluated_at = now() WHERE id = $1`, [r.id]);
  }
  // Retractions withdraw alerts that pointed at a now-retracted record.
  await q(`UPDATE alerts a SET status = 'withdrawn' FROM source_records r WHERE a.record_id = r.id AND a.workspace_id = $1 AND r.record_status = 'retracted' AND a.status <> 'withdrawn'`, [ctx.workspaceId]);
  return { rules: rules.length, created };
}

export async function listRules(ctx: RequestContext) {
  return q(`SELECT w.id, w.name, w.rule, w.status, w.created_at, w.last_evaluated_at, (SELECT count(*) FROM alerts a WHERE a.rule_id = w.id)::int AS alerts FROM watch_rules w WHERE w.workspace_id = $1 ORDER BY w.created_at DESC`, [ctx.workspaceId]);
}

export async function listAlerts(ctx: RequestContext) {
  return q(
    `SELECT a.id, a.rule_id, w.name AS rule_name, a.event_id, a.record_id, a.why, a.status, a.snoozed_until, a.created_at,
            coalesce(e.title, r.title) AS title, e.occurred_start, r.published_at, r.publisher, coalesce(e.state, r.evidence_state) AS state
       FROM alerts a JOIN watch_rules w ON w.id = a.rule_id LEFT JOIN events e ON e.id = a.event_id LEFT JOIN source_records r ON r.id = a.record_id
      WHERE a.workspace_id = $1 ORDER BY a.created_at DESC LIMIT 200`,
    [ctx.workspaceId],
  );
}

export async function setRuleStatus(ctx: RequestContext, id: string, status: "active" | "paused" | "deleted") {
  const ok = await q1(`SELECT 1 FROM watch_rules WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId]);
  if (!ok) throw new AppError("not_found", "Watch rule not found.");
  if (status === "deleted") await q(`DELETE FROM watch_rules WHERE id = $1`, [id]);
  else await q(`UPDATE watch_rules SET status = $2 WHERE id = $1`, [id, status]);
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: `watch.${status}`, targetType: "watch_rule", targetId: id, result: "ok", mode: ctx.mode });
}

export async function setAlertStatus(ctx: RequestContext, id: string, status: "seen" | "acknowledged" | "snoozed" | "new", snoozeHours?: number) {
  const res = await q(`UPDATE alerts SET status = $3, snoozed_until = CASE WHEN $3 = 'snoozed' THEN now() + make_interval(hours => $4) ELSE NULL END WHERE id = $1 AND workspace_id = $2 RETURNING id`, [id, ctx.workspaceId, status, snoozeHours ?? 4]);
  if (!res.length) throw new AppError("not_found", "Alert not found.");
}
