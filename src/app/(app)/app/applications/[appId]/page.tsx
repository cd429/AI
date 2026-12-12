import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Download } from "lucide-react";
import { can, requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { getApplication, listSnapshots, latestSnapshots, listRisks } from "@/lib/data/apps";
import { MAX_UPLOAD_BYTES, scansThisMonth } from "@/lib/data/scans";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/card";
import { Badge, SeverityBadge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";
import { UploadSnapshot } from "@/components/app/upload-snapshot";
import { buttonVariants } from "@/components/ui/button";
import { formatBytes, formatDate, relativeTime } from "@/lib/utils";

export default async function ApplicationOverview({ params }: PageProps<"/app/applications/[appId]">) {
  const { appId } = await params;
  const ctx = await requireOrg();
  const data = await withUser(ctx.user.id, async (tx) => {
    const app = await getApplication(tx, ctx.org.id, appId);
    if (!app) return null;
    // One transaction = one connection: run queries sequentially.
    const snapshots = await listSnapshots(tx, appId);
    const latest = await latestSnapshots(tx, appId, 1);
    const risks = await listRisks(tx, appId);
    const used = await scansThisMonth(tx, ctx.org.id);
    const jobs = (await tx.query("select id, status, error, source, duration_ms, created_at from scan_jobs where application_id = $1 order by created_at desc limit 10", [appId])).rows;
    return { app, snapshots, latest: latest[0] ?? null, risks, used, jobs };
  });
  if (!data) notFound();
  const { app, snapshots, latest, risks, used, jobs } = data;
  const b = latest?.blueprint;
  const openRisks = risks.filter((r) => r.status === "open");

  let disabledReason: string | undefined;
  if (!can(ctx.role, "scan.run")) disabledReason = "Your role can view this application but cannot import snapshots.";
  else if (app.status !== "active") disabledReason = "Restore this application from Settings to import snapshots.";
  else if (!ctx.user.emailVerified && process.env.REQUIRE_EMAIL_VERIFICATION !== "false") disabledReason = "Verify your email address to import snapshots (see the banner above).";
  else if (used >= ctx.plan.limits.scansPerMonth) disabledReason = `All ${ctx.plan.limits.scansPerMonth} scans included in your ${ctx.plan.name} plan this month have been used.`;

  return (
    <div className="space-y-4">
      {b ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
          <Stat label="Technologies" value={b.technologies.length} />
          <Stat label="Dependencies" value={b.dependencies.length} />
          <Stat label="API routes" value={b.routes.filter((r) => r.kind === "api").length} />
          <Stat label="DB tables" value={b.database.tables.length} />
          <Stat label="Env variables" value={b.envVars.filter((e) => !e.platformProvided).length} />
          <Stat label="Open risks" value={openRisks.length} tone={openRisks.some((r) => r.severity === "high" || r.severity === "critical") ? "critical" : openRisks.length ? "warning" : "success"} />
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title={b ? "Summary" : "Get started"} description={b ? `From snapshot #${latest!.sequence} · ${relativeTime(latest!.created_at)}` : "Upload a ZIP of your repository to generate the blueprint."} action={b ? <Link href={`/app/applications/${app.id}/blueprint`} className={buttonVariants({ variant: "ghost", size: "sm" })}>Open blueprint<ArrowRight /></Link> : undefined} />
          <CardBody>
            {b ? (
              <>
                <p className="text-sm leading-relaxed text-fg-2">{b.summary}</p>
                {openRisks.length > 0 && (
                  <ul className="mt-4 space-y-1.5">
                    {openRisks.slice(0, 4).map((r) => (
                      <li key={r.id} className="flex items-center gap-2 text-sm"><SeverityBadge severity={r.severity} /><Link href={`/app/applications/${app.id}/risks`} className="truncate hover:text-accent">{r.title}</Link></li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <ol className="list-decimal space-y-1 pl-5 text-sm text-fg-2">
                <li>On your computer, create a ZIP of the repository folder (exclude <code className="font-mono text-xs">node_modules</code> and build output).</li>
                <li>Upload it on the right. NEXAVRYN reads configuration and source files but never executes them.</li>
                <li>Review the blueprint, architecture map and risks. Upload again after changes to see what moved.</li>
              </ol>
            )}
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Import snapshot" description={`${used} of ${ctx.plan.limits.scansPerMonth} scans used this month`} />
          <CardBody>
            <UploadSnapshot appId={app.id} disabledReason={disabledReason} maxMb={MAX_UPLOAD_BYTES / 1024 / 1024} />
            <p className="mt-3 text-xs text-fg-3">
              Want to try it first? Download the synthetic demo archives:{" "}
              <a className="text-accent hover:underline" href="/demo/shiftzulu-snapshot-a.zip" download>snapshot A</a> ·{" "}
              <a className="text-accent hover:underline" href="/demo/shiftzulu-snapshot-b.zip" download>snapshot B</a>
            </p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Snapshot history" description="Each import is stored as a versioned, redacted structured snapshot. Raw source code is not retained." action={snapshots.length >= 2 ? <Link href={`/app/applications/${app.id}/changes`} className={buttonVariants({ variant: "secondary", size: "sm" })}>Compare snapshots</Link> : undefined} />
        {snapshots.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-fg-3">No snapshots yet.</p>
        ) : (
          <Table>
            <thead><tr><Th>#</Th><Th>Label</Th><Th>Source</Th><Th>Files</Th><Th>Technologies</Th><Th>Fingerprint</Th><Th>Imported</Th><Th><span className="sr-only">Export</span></Th></tr></thead>
            <tbody>
              {snapshots.map((s) => (
                <tr key={s.id}>
                  <Td className="font-mono">{s.sequence}</Td>
                  <Td>{s.label}{s.commit_ref && <span className="ml-2 font-mono text-xs text-fg-3">{s.commit_ref}</span>}</Td>
                  <Td><Badge tone={s.source === "demo" ? "warning" : "outline"}>{s.source === "demo" ? "synthetic" : "zip"}</Badge></Td>
                  <Td className="font-mono text-xs">{s.file_count} · {formatBytes(Number(s.total_bytes))}</Td>
                  <Td className="font-mono text-xs">{s.technology_count}</Td>
                  <Td className="font-mono text-xs text-fg-3">{s.archive_sha256.slice(0, 12)}</Td>
                  <Td className="text-xs text-fg-2">{formatDate(s.created_at, true)}</Td>
                  <Td><a href={`/api/applications/${app.id}/export?kind=blueprint&snapshot=${s.id}`} className="inline-flex items-center gap-1 text-xs text-accent hover:underline"><Download className="size-3" />JSON</a></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader title="Scan jobs" description="Most recent first" />
        <Table>
          <thead><tr><Th>Status</Th><Th>Source</Th><Th>Duration</Th><Th>Started</Th><Th>Details</Th></tr></thead>
          <tbody>
            {jobs.length === 0 && <tr><Td colSpan={5} className="py-6 text-center text-fg-3">No scans yet.</Td></tr>}
            {jobs.map((j) => (
              <tr key={j.id}>
                <Td><Badge tone={j.status === "succeeded" ? "success" : j.status === "failed" ? "critical" : "accent"}>{j.status}</Badge></Td>
                <Td className="text-xs">{j.source}</Td>
                <Td className="font-mono text-xs">{j.duration_ms != null ? `${j.duration_ms} ms` : "—"}</Td>
                <Td className="text-xs text-fg-2">{formatDate(j.created_at, true)}</Td>
                <Td className="text-xs text-fg-2">{j.error ?? ""}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
