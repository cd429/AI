import type { Metadata } from "next";
import Link from "next/link";
import { Activity, CheckCircle2, GitCommitHorizontal, ScrollText, ShieldAlert, XCircle } from "lucide-react";
import { can, hasFeature, requireOrg } from "@/lib/authz";
import { withSystem, withUser } from "@/lib/db";
import { PageHeader } from "@/components/app/page-header";
import { Card } from "@/components/ui/card";
import { Badge, SeverityBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty";
import { Table, Td, Th } from "@/components/ui/table";
import { formatDate, relativeTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Activity" };

type Event = { at: string; kind: "snapshot" | "scan_failed" | "risk" | "risk_resolved" | "review"; title: string; detail?: string; href: string; severity?: "informational" | "low" | "moderate" | "high" | "critical" };

export default async function ActivityPage({ searchParams }: PageProps<"/app/activity">) {
  const ctx = await requireOrg();
  const sp = await searchParams;
  const canAudit = can(ctx.role, "audit.read") && hasFeature(ctx, "auditLog");
  const view = sp.view === "audit" && canAudit ? "audit" : "feed";
  const tabs = (
    <div className="mb-4 flex gap-1 text-xs" role="tablist">
      <Link href="/app/activity" role="tab" aria-selected={view === "feed"} className={`rounded-md border px-2.5 py-1 ${view === "feed" ? "border-accent bg-accent-soft text-fg" : "border-border text-fg-2"}`}>Activity feed</Link>
      {canAudit && <Link href="/app/activity?view=audit" role="tab" aria-selected={view === "audit"} className={`rounded-md border px-2.5 py-1 ${view === "audit" ? "border-accent bg-accent-soft text-fg" : "border-border text-fg-2"}`}>Audit log</Link>}
    </div>
  );

  if (view === "audit") {
    const logs = await withUser(ctx.user.id, async (tx) =>
      (await tx.query("select id, actor_id, action, target_type, target_id, metadata, ip, created_at from audit_logs where organization_id = $1 order by created_at desc limit 200", [ctx.org.id])).rows,
    );
    const actors = await withSystem(async (tx) => new Map((await tx.query("select id, email from users where id = any($1::uuid[])", [[...new Set(logs.map((l) => l.actor_id).filter(Boolean))]])).rows.map((r) => [r.id, r.email])));
    return (
      <div className="mx-auto max-w-6xl">
        <PageHeader title="Audit log" description="Security-relevant actions in this organization (latest 200). Visible to owners and admins." crumbs={[{ href: "/app", label: "Command Center" }, { label: "Audit log" }]} />
        {tabs}
        <Card className="overflow-x-auto">
          <Table>
            <thead><tr><Th>When</Th><Th>Actor</Th><Th>Action</Th><Th>Target</Th><Th>Details</Th><Th>IP</Th></tr></thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <Td className="whitespace-nowrap text-xs text-fg-3" title={formatDate(l.created_at, true)}>{relativeTime(l.created_at)}</Td>
                  <Td className="text-xs">{l.actor_id ? (actors.get(l.actor_id) ?? "deleted user") : "system"}</Td>
                  <Td><code className="font-mono text-xs">{l.action}</code></Td>
                  <Td className="text-xs text-fg-3">{l.target_type ?? "—"}</Td>
                  <Td className="max-w-xs truncate font-mono text-[11px] text-fg-3">{Object.keys(l.metadata ?? {}).length ? JSON.stringify(l.metadata) : ""}</Td>
                  <Td className="font-mono text-[11px] text-fg-3">{l.ip ?? ""}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {logs.length === 0 && <p className="p-6 text-center text-sm text-fg-3">No audit entries yet.</p>}
        </Card>
      </div>
    );
  }

  const events = await withUser(ctx.user.id, async (tx) => {
    const out: Event[] = [];
    const snaps = await tx.query(
      `select s.id, s.sequence, s.label, s.created_at, s.file_count, a.id as app_id, a.name as app_name,
              (select count(*) from application_changes c where c.target_snapshot_id = s.id)::int as changes
         from repository_snapshots s join applications a on a.id = s.application_id where s.organization_id = $1 order by s.created_at desc limit 50`,
      [ctx.org.id],
    );
    for (const s of snaps.rows) out.push({ at: s.created_at, kind: "snapshot", title: `${s.app_name}: snapshot #${s.sequence} imported`, detail: `${s.label} · ${s.file_count} files analysed · ${s.changes} change(s) detected`, href: `/app/applications/${s.app_id}` });
    const failed = await tx.query(
      "select j.created_at, j.error, a.id as app_id, a.name as app_name from scan_jobs j join applications a on a.id = j.application_id where j.organization_id = $1 and j.status = 'failed' order by j.created_at desc limit 20",
      [ctx.org.id],
    );
    for (const f of failed.rows) out.push({ at: f.created_at, kind: "scan_failed", title: `${f.app_name}: import failed`, detail: f.error ?? undefined, href: `/app/applications/${f.app_id}` });
    const risks = await tx.query(
      "select r.title, r.severity, r.detected_at, r.resolved_at, r.status, a.id as app_id, a.name as app_name from risk_findings r join applications a on a.id = r.application_id where r.organization_id = $1 order by greatest(r.detected_at, coalesce(r.resolved_at, r.detected_at)) desc limit 50",
      [ctx.org.id],
    );
    for (const r of risks.rows) {
      out.push({ at: r.detected_at, kind: "risk", title: `${r.app_name}: ${r.title}`, href: `/app/applications/${r.app_id}/risks`, severity: r.severity });
      if (r.resolved_at) out.push({ at: r.resolved_at, kind: "risk_resolved", title: `${r.app_name}: resolved — ${r.title}`, href: `/app/applications/${r.app_id}/risks?status=resolved` });
    }
    const reviews = await tx.query(
      "select c.title, c.review_status, c.reviewed_at, a.id as app_id, a.name as app_name from application_changes c join applications a on a.id = c.application_id where c.organization_id = $1 and c.reviewed_at is not null order by c.reviewed_at desc limit 30",
      [ctx.org.id],
    );
    for (const r of reviews.rows) out.push({ at: r.reviewed_at, kind: "review", title: `${r.app_name}: change ${r.review_status}`, detail: r.title, href: `/app/applications/${r.app_id}/changes` });
    return out.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 100);
  });

  const ICON = { snapshot: GitCommitHorizontal, scan_failed: XCircle, risk: ShieldAlert, risk_resolved: CheckCircle2, review: ScrollText };
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Activity feed" description="Imports, detected changes, risk updates and reviews across your applications." crumbs={[{ href: "/app", label: "Command Center" }, { label: "Activity" }]} />
      {tabs}
      {events.length === 0 ? (
        <EmptyState icon={<Activity />} title="No activity yet" description="Import a snapshot or load the SHIFTZULU demo to see activity here." />
      ) : (
        <Card>
          <ol className="divide-y divide-border">
            {events.map((e, i) => {
              const Icon = ICON[e.kind];
              return (
                <li key={i} className="flex items-start gap-3 px-4 py-3">
                  <Icon className={`mt-0.5 size-4 shrink-0 ${e.kind === "scan_failed" ? "text-critical" : e.kind === "risk_resolved" ? "text-success" : e.kind === "risk" ? "text-warning" : "text-accent"}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <Link href={e.href} className="text-sm hover:text-accent">{e.title}</Link>
                    {e.detail && <p className="truncate text-xs text-fg-3">{e.detail}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {e.severity && <SeverityBadge severity={e.severity} />}
                    {e.kind === "risk_resolved" && <Badge tone="success">resolved</Badge>}
                    <time className="text-xs text-fg-3" dateTime={new Date(e.at).toISOString()} title={formatDate(e.at, true)}>{relativeTime(e.at)}</time>
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      )}
    </div>
  );
}
