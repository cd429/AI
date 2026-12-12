import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Download, FileText, LifeBuoy } from "lucide-react";
import { hasFeature, requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { getApplication, getSnapshot, latestSnapshots, listSnapshots } from "@/lib/data/apps";
import { buildContextInput, buildRecoveryInput } from "@/lib/data/exports";
import { CONTEXT_SECTIONS, renderContext } from "@/engine/context";
import { buildRecoveryData } from "@/engine/recovery";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Context & Recovery" };

const STATUS: Record<string, { label: string; tone: "success" | "accent" | "neutral" | "warning" }> = {
  tested: { label: "Tested procedure", tone: "success" },
  user_confirmed: { label: "User-confirmed", tone: "accent" },
  documented: { label: "Documented", tone: "neutral" },
  missing: { label: "Missing information", tone: "warning" },
};

export default async function ContinuityPage({ params, searchParams }: PageProps<"/app/applications/[appId]/continuity">) {
  const { appId } = await params;
  const sp = await searchParams;
  const ctx = await requireOrg();
  const data = await withUser(ctx.user.id, async (tx) => {
    const app = await getApplication(tx, ctx.org.id, appId);
    if (!app) return null;
    const snapshots = await listSnapshots(tx, appId);
    const snap = typeof sp.snapshot === "string" ? await getSnapshot(tx, appId, sp.snapshot) : (await latestSnapshots(tx, appId, 1))[0];
    if (!snap) return { app, snapshots, snap: null, context: null, recovery: null };
    const context = renderContext(await buildContextInput(tx, app, snap, CONTEXT_SECTIONS.map((s) => s.id)), "claude");
    const recovery = buildRecoveryData(await buildRecoveryInput(tx, app, snap));
    return { app, snapshots, snap, context, recovery };
  });
  if (!data) notFound();
  const { app, snapshots, snap, context, recovery } = data;
  if (!snap || !context || !recovery) {
    return <EmptyState icon={<LifeBuoy />} title="No snapshot yet" description="Import a repository snapshot to generate an AI context package and a recovery package." action={<Link className={buttonVariants()} href={`/app/applications/${app.id}`}>Import snapshot</Link>} />;
  }
  const exportBase = `/api/applications/${app.id}/export`;
  const counts = { tested: 0, user_confirmed: 0, documented: 0, missing: 0 } as Record<string, number>;
  for (const s of recovery.scenarios) counts[s.status]++;

  return (
    <div className="space-y-6">
      {snapshots.length > 1 && (
        <form className="flex items-end gap-2 text-xs">
          <label className="text-fg-3">Generate from snapshot
            <select name="snapshot" defaultValue={snap.id} className="mt-1 block h-8 rounded-md border border-border bg-surface px-2 text-fg">{snapshots.map((s) => <option key={s.id} value={s.id}>#{s.sequence} — {s.label}</option>)}</select>
          </label>
          <button className={buttonVariants({ variant: "secondary", size: "sm" })}>Use snapshot</button>
        </form>
      )}

      <section id="context" aria-labelledby="ctx-h" className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <Card>
          <CardHeader title={<span id="ctx-h">AI context package</span>} description="Give a new AI coding session accurate context about this application. Built from the stored blueprint only: no source code, no secret values." />
          <CardBody>
            <form action={exportBase} method="get" className="space-y-4">
              <input type="hidden" name="kind" value="context" />
              <input type="hidden" name="snapshot" value={snap.id} />
              <fieldset>
                <legend className="mb-2 text-xs font-medium text-fg-2">Sections</legend>
                <div className="space-y-1.5">
                  {CONTEXT_SECTIONS.map((s) => (
                    <label key={s.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="sections" value={s.id} defaultChecked className="accent-[var(--accent)]" />{s.label}</label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-2 text-xs font-medium text-fg-2">Format</legend>
                <div className="grid grid-cols-2 gap-1.5 text-sm">
                  {[["claude", "CLAUDE.md"], ["agents", "AGENTS.md"], ["markdown", "Markdown"], ["json", "JSON"]].map(([v, l], i) => (
                    <label key={v} className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5 has-[:checked]:border-accent has-[:checked]:bg-accent-soft"><input type="radio" name="format" value={v} defaultChecked={i === 0} className="accent-[var(--accent)]" />{l}</label>
                  ))}
                </div>
              </fieldset>
              <button className={buttonVariants({ className: "w-full" })}><Download />Download context package</button>
              <p className="text-xs text-fg-3">Founder instructions come from <Link className="text-accent hover:underline" href={`/app/applications/${app.id}/settings`}>application settings</Link>.</p>
            </form>
          </CardBody>
        </Card>
        <Card className="min-w-0">
          <CardHeader title="Preview" description={`CLAUDE.md with all sections · snapshot #${snap.sequence}`} action={<Badge tone="outline"><FileText className="size-3" />{(context.content.length / 1024).toFixed(1)} KB</Badge>} />
          <CardBody className="prose-nx max-h-[560px] overflow-auto text-sm">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{context.content.replace(/<!--([\s\S]*?)-->/g, (_m, c: string) => `> ${c.trim()}`)}</ReactMarkdown>
          </CardBody>
        </Card>
      </section>

      <section id="recovery" aria-labelledby="rec-h" className="scroll-mt-20 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="rec-h" className="text-base font-semibold">Recovery package</h2>
            <p className="text-sm text-fg-2">What someone would need to restore, hand over or migrate this application. Documentation is not proof of recoverability: only procedures with a recorded test date are marked tested.</p>
          </div>
          {hasFeature(ctx, "recoveryPackages") ? <div className="flex flex-wrap gap-2">
            <a className={buttonVariants({ variant: "secondary", size: "sm" })} href={`${exportBase}?kind=recovery&format=markdown&snapshot=${snap.id}`}><Download />Markdown</a>
            <a className={buttonVariants({ variant: "secondary", size: "sm" })} href={`${exportBase}?kind=recovery&format=json&snapshot=${snap.id}`}><Download />JSON</a>
            <a className={buttonVariants({ variant: "secondary", size: "sm" })} href={`${exportBase}?kind=recovery&format=html&snapshot=${snap.id}`}><Download />Printable HTML</a>
          </div> : <Link href="/app/billing" className={buttonVariants({ size: "sm" })}>Upgrade to download recovery packages</Link>}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Tested procedures" value={counts.tested} tone={counts.tested ? "success" : "default"} />
          <Stat label="User-confirmed" value={counts.user_confirmed} />
          <Stat label="Documented only" value={counts.documented} />
          <Stat label="Missing information" value={counts.missing} tone={counts.missing ? "warning" : "success"} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="Recovery scenarios" />
            <ul className="divide-y divide-border">
              {recovery.scenarios.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <div className="min-w-0"><div className="truncate">{s.title}</div>{s.relatedServices.length > 0 && <div className="truncate text-xs text-fg-3">{s.relatedServices.join(", ")}</div>}</div>
                  <Badge tone={STATUS[s.status].tone}>{STATUS[s.status].label}</Badge>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Founder input required" description="Fill these in on the blueprint's ownership section and application settings." action={<Link className={buttonVariants({ variant: "ghost", size: "sm" })} href={`/app/applications/${app.id}/blueprint#ownership`}>Edit ownership</Link>} />
            {recovery.missing.length === 0 ? (
              <CardBody className="text-sm text-success">Nothing missing from the checklist.</CardBody>
            ) : (
              <ul className="max-h-96 divide-y divide-border overflow-auto">
                {recovery.missing.map((m) => <li key={m} className="px-4 py-2 text-sm text-fg-2">{m}</li>)}
              </ul>
            )}
          </Card>
        </div>
      </section>
    </div>
  );
}
