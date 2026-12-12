import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Boxes, CheckCircle2, PlayCircle, Plus } from "lucide-react";
import { requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader, Stat } from "@/components/ui/card";
import { SeverityBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty";
import { buttonVariants } from "@/components/ui/button";
import { AppIcon } from "@/components/app/app-icon";
import { relativeTime } from "@/lib/utils";
import { loadDemoAction } from "./applications/actions";

export const metadata: Metadata = { title: "Home" };

type Sev = "informational" | "low" | "moderate" | "high" | "critical";

/** Home: a calm summary. Detailed analysis lives inside each application. */
export default async function HomePage() {
  const ctx = await requireOrg();
  const data = await withUser(ctx.user.id, async (tx) => {
    const apps = (await tx.query(
      `select a.id, a.name, a.icon, a.is_demo, ls.created_at as last_scan,
              coalesce(jsonb_array_length(ls.blueprint -> 'technologies'), 0) as tech_count,
              (select count(*) from risk_findings r where r.application_id = a.id and r.status = 'open')::int as open_risks,
              (select count(*) from application_changes c where c.application_id = a.id and c.review_status = 'new')::int as new_changes
         from applications a
         left join lateral (select blueprint, created_at from repository_snapshots s where s.application_id = a.id order by sequence desc limit 1) ls on true
        where a.organization_id = $1 and a.status = 'active' order by a.updated_at desc`,
      [ctx.org.id],
    )).rows as { id: string; name: string; icon: string; is_demo: boolean; last_scan: string | null; tech_count: number; open_risks: number; new_changes: number }[];
    // What needs a decision: open high/critical risks first, then unreviewed important changes.
    const attention = (await tx.query(
      `(select 'risk' as kind, r.id, r.title, r.severity, r.detected_at as at, a.id as app_id, a.name as app_name
          from risk_findings r join applications a on a.id = r.application_id
         where r.organization_id = $1 and r.status = 'open' and r.severity in ('critical','high','moderate'))
       union all
       (select 'change', c.id, c.title, c.severity, c.created_at, a.id, a.name
          from application_changes c join applications a on a.id = c.application_id
         where c.organization_id = $1 and c.review_status = 'new' and c.severity in ('critical','high'))
       order by 4 desc, 5 desc limit 6`,
      [ctx.org.id],
    )).rows as { kind: "risk" | "change"; id: string; title: string; severity: Sev; at: string; app_id: string; app_name: string }[];
    const lastScan = (await tx.query("select max(finished_at) as t from scan_jobs where organization_id = $1 and status = 'succeeded'", [ctx.org.id])).rows[0].t as string | null;
    return { apps, attention, lastScan };
  });

  if (data.apps.length === 0) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title={`Welcome${ctx.user.displayName ? `, ${ctx.user.displayName}` : ""}`} description="Add an application to see what it's built with, what changed and what needs attention." />
        <EmptyState
          icon={<Boxes />}
          title="No applications yet"
          description="Upload a ZIP of your repository, or try the synthetic demo app to see how it works."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/app/applications/new" className={buttonVariants()}><Plus />Add application</Link>
              <form action={loadDemoAction}><button className={buttonVariants({ variant: "secondary" })}><PlayCircle />Try the demo</button></form>
            </div>
          }
        />
      </div>
    );
  }

  const openRisks = data.apps.reduce((s, a) => s + a.open_risks, 0);
  const newChanges = data.apps.reduce((s, a) => s + a.new_changes, 0);
  // Severity order for sorting the attention list (text sort above is a fallback).
  const order: Sev[] = ["critical", "high", "moderate", "low", "informational"];
  const attention = [...data.attention].sort((x, y) => order.indexOf(x.severity) - order.indexOf(y.severity));

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <PageHeader
        title={`Welcome back${ctx.user.displayName ? `, ${ctx.user.displayName}` : ""}`}
        description="Here's where your applications stand."
        actions={<Link href="/app/applications/new" className={buttonVariants({ size: "sm" })}><Plus />Add application</Link>}
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Applications" value={data.apps.length} />
        <Stat label="Open risks" value={openRisks} tone={openRisks ? "warning" : "success"} />
        <Stat label="Changes to review" value={newChanges} />
        <Stat label="Last scan" value={<span className="text-lg">{relativeTime(data.lastScan)}</span>} />
      </div>

      <Card>
        <CardHeader title="Needs your attention" description="The most important open risks and unreviewed changes." />
        {attention.length === 0 ? (
          <div className="flex items-center gap-3 px-5 py-8 text-sm text-fg-2"><CheckCircle2 className="size-5 text-success" />Nothing important is waiting on you.</div>
        ) : (
          <ul className="divide-y divide-border">
            {attention.map((i) => (
              <li key={i.kind + i.id}>
                <Link href={`/app/applications/${i.app_id}/${i.kind === "risk" ? "risks" : "changes"}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-surface-2">
                  <SeverityBadge severity={i.severity} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{i.title}</div>
                    <div className="text-xs text-fg-3">{i.app_name} · {i.kind === "risk" ? "Risk" : "Change"} · {relativeTime(i.at)}</div>
                  </div>
                  <ArrowRight className="size-4 shrink-0 text-fg-3" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <section aria-labelledby="apps-h">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="apps-h" className="text-base font-semibold">Your applications</h2>
          <Link href="/app/applications" className="text-sm text-accent hover:underline">View all</Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {data.apps.slice(0, 6).map((a) => (
            <Link key={a.id} href={`/app/applications/${a.id}`} className="group rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow)] transition-colors hover:border-accent/40">
              <div className="flex items-center gap-3">
                <AppIcon icon={a.icon} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{a.name}</div>
                  <div className="text-xs text-fg-3">{a.last_scan ? `Scanned ${relativeTime(a.last_scan)}` : "Not scanned yet"}{a.is_demo ? " · demo data" : ""}</div>
                </div>
                <ArrowRight className="size-4 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </div>
              <div className="mt-4 flex gap-6 text-sm">
                <span><span className="font-semibold">{a.tech_count}</span> <span className="text-fg-3">technologies</span></span>
                <span><span className={a.open_risks ? "font-semibold text-warning" : "font-semibold"}>{a.open_risks}</span> <span className="text-fg-3">open risks</span></span>
                <span><span className="font-semibold">{a.new_changes}</span> <span className="text-fg-3">to review</span></span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
