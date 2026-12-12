import type { Metadata } from "next";
import Link from "next/link";
import { Boxes, FileClock, GitCompareArrows, PlayCircle, Plus } from "lucide-react";
import { requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/card";
import { Badge, SeverityBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty";
import { buttonVariants } from "@/components/ui/button";
import { HBarChart, SEVERITY_COLORS, TrendChart } from "@/components/app/charts";
import { relativeTime } from "@/lib/utils";
import { loadDemoAction } from "./applications/actions";
import type { Blueprint } from "@/engine/types";

export const metadata: Metadata = { title: "Command Center" };

const SEVERITIES = ["critical", "high", "moderate", "low", "informational"] as const;

export default async function OverviewPage({ searchParams }: PageProps<"/app">) {
  const ctx = await requireOrg();
  const sp = await searchParams;
  const days = [7, 30, 90, 365].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const appFilter = typeof sp.app === "string" && /^[0-9a-f-]{36}$/.test(sp.app) ? sp.app : null;
  const severity = typeof sp.severity === "string" && (SEVERITIES as readonly string[]).includes(sp.severity) ? sp.severity : null;

  const data = await withUser(ctx.user.id, async (tx) => {
    const apps = (await tx.query(
      `select a.id, a.name, a.is_demo, a.repository_url, ls.blueprint, ls.created_at as last_scan
         from applications a
         left join lateral (select blueprint, created_at from repository_snapshots s where s.application_id = a.id order by sequence desc limit 1) ls on true
        where a.organization_id = $1 and a.status = 'active' and ($2::uuid is null or a.id = $2)`,
      [ctx.org.id, appFilter],
    )).rows as { id: string; name: string; is_demo: boolean; repository_url: string | null; blueprint: Blueprint | null; last_scan: string | null }[];
    const changes = (await tx.query(
      `select to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as day, severity, count(*)::int as n
         from application_changes where organization_id = $1 and created_at > now() - make_interval(days => $2)
          and ($3::uuid is null or application_id = $3) and ($4::text is null or severity::text = $4)
        group by 1, 2`,
      [ctx.org.id, days, appFilter, severity],
    )).rows as { day: string; severity: string; n: number }[];
    const risks = (await tx.query(
      `select severity, count(*)::int as n from risk_findings where organization_id = $1 and status = 'open' and ($2::uuid is null or application_id = $2) and ($3::text is null or severity::text = $3) group by severity`,
      [ctx.org.id, appFilter, severity],
    )).rows as { severity: string; n: number }[];
    const recentChanges = (await tx.query(
      `select c.id, c.title, c.severity, c.created_at, c.review_status, a.name as app_name, a.id as app_id
         from application_changes c join applications a on a.id = c.application_id
        where c.organization_id = $1 and ($2::uuid is null or c.application_id = $2) and ($3::text is null or c.severity::text = $3)
        order by c.created_at desc, array_position(array['critical','high','moderate','low','informational']::severity_level[], c.severity) limit 8`,
      [ctx.org.id, appFilter, severity],
    )).rows;
    const jobs = (await tx.query(`select status, finished_at from scan_jobs where organization_id = $1 order by created_at desc limit 50`, [ctx.org.id])).rows;
    const outdated = (await tx.query(`select count(*)::int as n from risk_findings where organization_id = $1 and status = 'open' and risk_key = 'docs.outdated'`, [ctx.org.id])).rows[0].n as number;
    return { apps, changes, risks, recentChanges, jobs, outdated };
  });

  const allApps = await withUser(ctx.user.id, async (tx) => (await tx.query("select id, name from applications where organization_id = $1 and status = 'active' order by name", [ctx.org.id])).rows as { id: string; name: string }[]);

  if (allApps.length === 0) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Command Center" description="Your operational overview appears here once an application has been analysed." />
        <EmptyState
          icon={<Boxes />}
          title="No applications yet"
          description="Create an application and upload a repository ZIP, or load the synthetic SHIFTZULU demo to see real engine output in seconds."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/app/applications/new" className={buttonVariants()}><Plus />Create application</Link>
              <form action={loadDemoAction}><button className={buttonVariants({ variant: "secondary" })}><PlayCircle />Load demo application</button></form>
            </div>
          }
        />
      </div>
    );
  }

  const analysed = data.apps.filter((a) => a.blueprint);
  const services = new Set<string>();
  const categoryCounts = new Map<string, number>();
  let deps = 0;
  for (const a of analysed) {
    deps += a.blueprint!.dependencies.length;
    for (const t of a.blueprint!.technologies) {
      if (["database", "auth", "payments", "email", "ai_provider", "storage", "hosting", "external_api", "background_jobs", "monitoring", "analytics"].includes(t.category)) services.add(t.technology);
      categoryCounts.set(t.category, (categoryCounts.get(t.category) ?? 0) + 1);
    }
  }
  const lastScan = data.jobs.find((j) => j.status === "succeeded")?.finished_at ?? null;
  const failedScans = data.jobs.filter((j) => j.status === "failed").length;
  const openRisks = data.risks.reduce((s, r) => s + r.n, 0);
  const highRisks = data.risks.filter((r) => r.severity === "critical" || r.severity === "high").reduce((s, r) => s + r.n, 0);
  const totalChanges = data.changes.reduce((s, c) => s + c.n, 0);

  const trend: { date: string; value: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
    trend.push({ date: d.slice(5), value: data.changes.filter((c) => c.day === d).reduce((s, c) => s + c.n, 0) });
  }
  const docCoverage = analysed.map((a) => {
    const docs = a.blueprint!.docs;
    const checks = [docs.some((d) => d.kind === "readme"), docs.some((d) => d.mentions.deployment), docs.some((d) => d.mentions.recovery), docs.some((d) => d.mentions.backup), docs.some((d) => d.kind === "claude" || d.kind === "agents"), a.blueprint!.envVars.every((e) => e.platformProvided || e.documentedIn.length > 0)];
    return { name: a.name, value: Math.round((checks.filter(Boolean).length / checks.length) * 100) };
  });

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Command Center"
        description={`Operational overview for ${ctx.org.name}. Every number links back to stored scan records.`}
        actions={<Link href="/app/applications/new" className={buttonVariants({ variant: "secondary", size: "sm" })}><Plus />New application</Link>}
      />
      <form className="mb-5 flex flex-wrap items-end gap-2 text-xs" aria-label="Filters">
        <label className="flex flex-col gap-1 text-fg-3">Application
          <select name="app" defaultValue={appFilter ?? ""} className="h-8 rounded-md border border-border bg-surface px-2 text-fg">
            <option value="">All applications</option>
            {allApps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-fg-3">Date range
          <select name="days" defaultValue={String(days)} className="h-8 rounded-md border border-border bg-surface px-2 text-fg">
            {[7, 30, 90, 365].map((d) => <option key={d} value={d}>Last {d} days</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-fg-3">Severity
          <select name="severity" defaultValue={severity ?? ""} className="h-8 rounded-md border border-border bg-surface px-2 text-fg">
            <option value="">All severities</option>
            {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <button className={buttonVariants({ variant: "secondary", size: "sm" })}>Apply</button>
        {(appFilter || severity || days !== 30) && <Link href="/app" className="px-2 py-2 text-fg-3 hover:text-fg">Reset</Link>}
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Stat label="Applications" value={data.apps.length} hint={`${data.apps.filter((a) => a.is_demo).length} demo`} />
        <Stat label="Repositories linked" value={data.apps.filter((a) => a.repository_url || a.blueprint).length} hint="URL recorded or snapshot imported" />
        <Stat label="Detected services" value={services.size} />
        <Stat label="Direct dependencies" value={deps} />
        <Stat label={`Changes (${days}d)`} value={totalChanges} />
        <Stat label="Open findings" value={openRisks} tone={openRisks ? "warning" : "default"} />
        <Stat label="High / critical risks" value={highRisks} tone={highRisks ? "critical" : "success"} />
        <Stat label="Last successful scan" value={<span className="text-base">{relativeTime(lastScan)}</span>} hint={failedScans ? `${failedScans} failed of last ${data.jobs.length}` : undefined} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Change frequency" description={`Detected changes per day, last ${days} days`} />
          <CardBody><TrendChart data={trend} /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Risk distribution" description="Open findings by severity" />
          <CardBody>
            <HBarChart data={SEVERITIES.map((s) => ({ name: s, key: s, value: data.risks.find((r) => r.severity === s)?.n ?? 0 }))} colorKey={SEVERITY_COLORS} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Dependency categories" description="Detected technologies by category" />
          <CardBody><HBarChart data={[...categoryCounts.entries()].map(([name, value]) => ({ name: name.replace(/_/g, " "), value })).sort((a, b) => b.value - a.value).slice(0, 10)} height={260} /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Documentation coverage" description="README, deployment, recovery, backup, AI context, env docs" />
          <CardBody>
            <HBarChart data={docCoverage} color="var(--cyan)" height={Math.max(120, docCoverage.length * 36)} />
            {data.outdated > 0 && <p className="mt-2 text-xs text-warning">{data.outdated} application(s) may have outdated documentation.</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Application portfolio" description="Technologies detected per application" />
          <CardBody>
            <HBarChart data={data.apps.map((a) => ({ name: a.name, value: a.blueprint?.technologies.length ?? 0 }))} color="var(--accent)" height={Math.max(120, data.apps.length * 36)} />
          </CardBody>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent changes" action={<GitCompareArrows className="size-4 text-fg-3" />} />
          <ul className="divide-y divide-border">
            {data.recentChanges.length === 0 && <li className="px-4 py-8 text-center text-sm text-fg-3">No changes yet. Import a second snapshot to compare.</li>}
            {data.recentChanges.map((c) => (
              <li key={c.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                <SeverityBadge severity={c.severity} />
                <div className="min-w-0 flex-1">
                  <Link href={`/app/applications/${c.app_id}/changes`} className="block truncate hover:text-accent">{c.title}</Link>
                  <span className="text-xs text-fg-3">{c.app_name} · {relativeTime(c.created_at)}</span>
                </div>
                {c.review_status === "new" && <Badge tone="accent">new</Badge>}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Monitoring status" action={<FileClock className="size-4 text-fg-3" />} />
          <CardBody className="space-y-2 text-sm text-fg-2">
            <p>Scans run when you import a snapshot. Scheduled scanning, uptime checks and provider announcements are on the roadmap and are not active yet.</p>
            <p className="text-xs text-fg-3">Infrastructure cost estimates appear here once expense tracking ships; use the <Link className="text-accent" href="/app/cost">cost simulator</Link> today.</p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
