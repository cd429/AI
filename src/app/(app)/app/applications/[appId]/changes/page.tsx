import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, GitCompareArrows } from "lucide-react";
import { can, requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { getApplication, getSnapshot, listChanges, listSnapshots } from "@/lib/data/apps";
import { compareBlueprints, DELTA_RULES, summariseChanges } from "@/engine/delta";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/card";
import { Badge, SeverityBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty";
import { buttonVariants } from "@/components/ui/button";
import { ChangeReview } from "@/components/app/change-review";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Change Intelligence" };

const SEVERITIES = ["critical", "high", "moderate", "low", "informational"] as const;

function Value({ v }: { v: unknown }) {
  if (v === null || v === undefined) return <span className="text-fg-3">—</span>;
  return <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] text-fg-2">{JSON.stringify(v, null, 2)}</pre>;
}

export default async function ChangesPage({ params, searchParams }: PageProps<"/app/applications/[appId]/changes">) {
  const { appId } = await params;
  const sp = await searchParams;
  const ctx = await requireOrg();
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : null);
  const data = await withUser(ctx.user.id, async (tx) => {
    const app = await getApplication(tx, ctx.org.id, appId);
    if (!app) return null;
    const snapshots = await listSnapshots(tx, appId);
    if (snapshots.length < 2) return { app, snapshots, base: null, target: null, stored: [], computed: null };
    const targetId = str("target") ?? snapshots[0].id;
    const target = await getSnapshot(tx, appId, targetId);
    const baseDefault = snapshots.find((s) => target && s.sequence < target.sequence)?.id ?? snapshots[1].id;
    const base = await getSnapshot(tx, appId, str("base") ?? baseDefault);
    if (!base || !target) return { app, snapshots, base: null, target: null, stored: [], computed: null };
    const stored = await listChanges(tx, appId, base.id, target.id);
    const computed = stored.length === 0 && base.id !== target.id ? compareBlueprints(base.blueprint, target.blueprint) : null;
    return { app, snapshots, base, target, stored, computed };
  });
  if (!data) notFound();
  const { app, snapshots, base, target, stored, computed } = data;

  if (snapshots.length < 2 || !base || !target) {
    return <EmptyState icon={<GitCompareArrows />} title="Import a second snapshot to compare" description="Change Intelligence compares two structured snapshots: dependencies, services, environment variables, database tables, routes, deployment configuration and documentation." action={<Link className={buttonVariants()} href={`/app/applications/${app.id}`}>Import snapshot</Link>} />;
  }

  const severity = str("severity");
  const category = str("category");
  const review = str("review");
  const rows = (stored.length ? stored.map((c) => ({ id: c.id, key: c.change_key, severity: c.severity, category: c.category, title: c.title, before: c.before_value, after: c.after_value, evidence: c.evidence, impact: c.impact, ruleId: c.rule_id, review: c.review_status, note: c.note, reviewedAt: c.reviewed_at }))
    : (computed ?? []).map((c) => ({ id: null as string | null, key: c.key, severity: c.severity, category: c.category, title: c.title, before: c.before, after: c.after, evidence: c.evidence, impact: c.impact, ruleId: c.ruleId, review: "new" as const, note: null, reviewedAt: null })));
  const summary = summariseChanges(rows.map((r) => ({ ...r, before: null, after: null, key: r.key, ruleId: r.ruleId, category: r.category as never })));
  const filtered = rows.filter((r) => (!severity || r.severity === severity) && (!category || r.category === category) && (!review || r.review === review));
  const categories = [...new Set(rows.map((r) => r.category))].sort();
  const canReview = can(ctx.role, "review.write") && stored.length > 0;
  const qs = new URLSearchParams({ kind: "changes", base: base.id, target: target.id }).toString();

  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-2 text-xs">
        <label className="text-fg-3">Base snapshot
          <select name="base" defaultValue={base.id} className="mt-1 block h-8 rounded-md border border-border bg-surface px-2 text-fg">{snapshots.map((s) => <option key={s.id} value={s.id}>#{s.sequence} — {s.label}</option>)}</select>
        </label>
        <span className="pb-2 text-fg-3">→</span>
        <label className="text-fg-3">Target snapshot
          <select name="target" defaultValue={target.id} className="mt-1 block h-8 rounded-md border border-border bg-surface px-2 text-fg">{snapshots.map((s) => <option key={s.id} value={s.id}>#{s.sequence} — {s.label}</option>)}</select>
        </label>
        <label className="text-fg-3">Severity
          <select name="severity" defaultValue={severity ?? ""} className="mt-1 block h-8 rounded-md border border-border bg-surface px-2 text-fg"><option value="">All</option>{SEVERITIES.map((s) => <option key={s}>{s}</option>)}</select>
        </label>
        <label className="text-fg-3">Category
          <select name="category" defaultValue={category ?? ""} className="mt-1 block h-8 rounded-md border border-border bg-surface px-2 text-fg"><option value="">All</option>{categories.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}</select>
        </label>
        <label className="text-fg-3">Review
          <select name="review" defaultValue={review ?? ""} className="mt-1 block h-8 rounded-md border border-border bg-surface px-2 text-fg"><option value="">All</option><option value="new">New</option><option value="acknowledged">Acknowledged</option><option value="reviewed">Reviewed</option></select>
        </label>
        <button className={buttonVariants({ variant: "secondary", size: "sm" })}>Compare</button>
        <div className="ml-auto flex gap-2">
          <a href={`/api/applications/${app.id}/export?${qs}&format=markdown`} className={buttonVariants({ variant: "secondary", size: "sm" })}><Download />Report (.md)</a>
          <a href={`/api/applications/${app.id}/export?${qs}&format=json`} className={buttonVariants({ variant: "secondary", size: "sm" })}><Download />JSON</a>
        </div>
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <Stat label="Total changes" value={summary.total} />
        {SEVERITIES.map((s) => <Stat key={s} label={s} value={summary.bySeverity[s]} tone={s === "critical" || s === "high" ? (summary.bySeverity[s] ? "critical" : "default") : s === "moderate" && summary.bySeverity[s] ? "warning" : "default"} />)}
      </div>

      {computed && <p className="rounded-md border border-border bg-surface-2 px-3 py-2 text-xs text-fg-2">These snapshots are not consecutive, so this comparison was computed on demand and is not stored. Review status is tracked on consecutive snapshot pairs.</p>}
      <p className="text-xs text-fg-3">Comparing #{base.sequence} ({formatDate(base.created_at, true)}) → #{target.sequence} ({formatDate(target.created_at, true)}). Severity follows NEXAVRYN&apos;s documented rules; a detected change is not a vulnerability or an incident, and NEXAVRYN does not claim a change broke anything.</p>

      {filtered.length === 0 ? (
        <Card><CardBody className="py-10 text-center text-sm text-fg-3">{rows.length ? "No changes match these filters." : "No differences between these snapshots."}</CardBody></Card>
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {filtered.map((c) => (
              <li key={c.key}>
                <details className="group">
                  <summary className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-surface-2">
                    <SeverityBadge severity={c.severity} />
                    <span className="min-w-0 flex-1 truncate text-sm">{c.title}</span>
                    <Badge tone="outline" className="hidden sm:inline-flex">{c.category.replace(/_/g, " ")}</Badge>
                    <Badge tone={c.review === "reviewed" ? "success" : c.review === "acknowledged" ? "accent" : "neutral"}>{c.review}</Badge>
                  </summary>
                  <div className="space-y-3 border-t border-border bg-bg-2 px-4 py-3">
                    <p className="text-sm text-fg-2"><span className="text-fg-3">Potential impact: </span>{c.impact}</p>
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="rounded-md border border-border p-2"><div className="mb-1 text-[11px] text-fg-3">Before (#{base.sequence})</div><Value v={c.before} /></div>
                      <div className="rounded-md border border-border p-2"><div className="mb-1 text-[11px] text-fg-3">After (#{target.sequence})</div><Value v={c.after} /></div>
                    </div>
                    <div className="text-xs"><span className="text-fg-3">Evidence: </span>{c.evidence.map((e, i) => <span key={i} className="mr-2 font-mono">{e.path}{e.excerpt ? ` — ${e.excerpt}` : ""}</span>)}</div>
                    <div className="text-xs text-fg-3">Rule <code className="font-mono">{c.ruleId}</code>: {DELTA_RULES[c.ruleId]?.description}{target.commit_ref ? <> · commit <span className="font-mono">{target.commit_ref}</span></> : null}</div>
                    {c.id && <ChangeReview appId={app.id} changeId={c.id} status={c.review} note={c.note} disabled={!canReview} />}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card>
        <CardHeader title="Notification preferences" />
        <CardBody className="text-sm text-fg-2">Every member receives an in-app notification when a scan completes and when high or critical changes are detected (one per snapshot, never duplicated). Email and digest delivery are planned and not active yet.</CardBody>
      </Card>
    </div>
  );
}
