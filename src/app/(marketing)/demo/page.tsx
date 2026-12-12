import type { Metadata } from "next";
import Link from "next/link";
import { Download, Info } from "lucide-react";
import { getDemo } from "@/lib/demo";
import { CATEGORY_LABEL } from "@/engine/graph";
import { ArchitectureMap } from "@/components/app/architecture-map";
import { CostSimulator } from "@/components/app/cost-simulator";
import { ToastProvider } from "@/components/app/toast";
import { Badge, EvidenceBadge, SeverityBadge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Live demo",
  description: "Explore NEXAVRYN with SHIFTZULU, a fictional SaaS analysed by the real engine. No account needed.",
};

const SECTIONS = [["overview", "Overview"], ["map", "Architecture"], ["changes", "Changes"], ["risks", "Risks"], ["downloads", "Downloads"], ["cost", "Cost planner"]] as const;

export default function DemoPage() {
  const d = getDemo();
  const b = d.b;
  return (
    <ToastProvider>
      <div className="border-b border-warning/30 bg-warning-soft">
        <p className="mx-auto flex max-w-6xl items-start gap-2 px-4 py-3 text-sm sm:px-6"><Info className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /><span><strong>Synthetic demonstration data.</strong> SHIFTZULU is a fictional app created to show {`NEXAVRYN`}. Its two repository snapshots were analysed by the same engine your own uploads use. Nothing here is a real customer or real metric.</span></p>
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-20 pt-12 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">SHIFTZULU Demo</h1>
        <p className="mt-2 max-w-2xl text-fg-2">A fictional shift-scheduling SaaS for security companies. Snapshot B adds an incident-reporting module, an AI summary feature and a scheduled job.</p>
        <nav aria-label="Demo sections" className="sticky top-16 z-20 -mx-4 mt-8 flex gap-1 overflow-x-auto border-b border-border bg-bg/90 px-4 backdrop-blur sm:mx-0 sm:px-0">
          {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`} className="whitespace-nowrap px-3 py-3 text-sm text-fg-2 hover:text-fg">{label}</a>)}
        </nav>

        <section id="overview" className="scroll-mt-32 pt-10">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[["Technologies", b.technologies.length], ["Database tables", b.database.tables.length], ["Changes A → B", d.changes.length], ["Open risks", d.risks.length]].map(([l, v]) => (
              <div key={l} className="rounded-xl border border-border bg-surface px-4 py-3.5 shadow-[var(--shadow)]"><div className="text-sm text-fg-2">{l}</div><div className="mt-1 text-2xl font-semibold">{v}</div></div>
            ))}
          </div>
          <div className="mt-6 rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow)]">
            <h2 className="font-semibold">Blueprint summary</h2>
            <p className="mt-2 text-fg-2">{b.summary}</p>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-fg-3"><tr><th className="py-2 pr-4 font-medium">Technology</th><th className="py-2 pr-4 font-medium">Category</th><th className="py-2 pr-4 font-medium">Evidence</th><th className="py-2 font-medium">Status</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {b.technologies.map((t) => (
                    <tr key={t.key}>
                      <td className="py-2.5 pr-4 font-medium">{t.name}</td>
                      <td className="py-2.5 pr-4 text-fg-2">{t.category.replace(/_/g, " ")}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs text-fg-3">{t.evidence[0] ? `${t.evidence[0].path}${t.evidence[0].line ? `:${t.evidence[0].line}` : ""}` : "—"}</td>
                      <td className="py-2.5"><EvidenceBadge classification={t.classification} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section id="map" className="scroll-mt-32 pt-14">
          <h2 className="text-xl font-semibold">Architecture</h2>
          <p className="mb-4 mt-1 text-fg-2">Drag, zoom, filter or click a box to see its evidence. Categories: {[...new Set(d.graph.nodes.map((n) => CATEGORY_LABEL[n.category]))].join(", ")}.</p>
          <ArchitectureMap appId="demo" appName="SHIFTZULU Demo" graph={d.graph} initialPositions={d.layout} autoPositions={d.layout} reviews={{}} risks={d.risks.map((r) => ({ id: r.key, title: r.title, severity: r.severity, evidence: r.evidence }))} ownership={[]} canEdit={false} />
        </section>

        <section id="changes" className="scroll-mt-32 pt-14">
          <h2 className="text-xl font-semibold">What changed from snapshot A to B</h2>
          <p className="mb-4 mt-1 text-fg-2">{d.changes.length} changes, each with evidence. Severity follows a documented rule table.</p>
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface shadow-[var(--shadow)]">
            {d.changes.map((c) => (
              <li key={c.key}>
                <details>
                  <summary className="flex cursor-pointer items-center gap-3 px-5 py-3.5 hover:bg-surface-2"><SeverityBadge severity={c.severity} /><span className="min-w-0 flex-1 truncate text-sm">{c.title}</span><span className="hidden text-xs text-fg-3 sm:inline">{c.category.replace(/_/g, " ")}</span></summary>
                  <div className="space-y-1.5 border-t border-border bg-bg px-5 py-3 text-sm text-fg-2">
                    <p>{c.impact}</p>
                    {c.evidence.slice(0, 3).map((e, i) => <p key={i} className="font-mono text-xs text-fg-3">{e.path}{e.excerpt ? ` — ${e.excerpt}` : ""}</p>)}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>

        <section id="risks" className="scroll-mt-32 pt-14">
          <h2 className="text-xl font-semibold">Risk findings</h2>
          <p className="mb-4 mt-1 text-fg-2">Operational gaps, not a security scan.</p>
          <div className="grid gap-4 md:grid-cols-2">
            {d.risks.map((r) => (
              <div key={r.key} className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow)]">
                <div className="flex items-center gap-2"><SeverityBadge severity={r.severity} /><Badge>{r.classification.replace(/_/g, " ")}</Badge></div>
                <h3 className="mt-3 font-medium">{r.title}</h3>
                <p className="mt-1 text-sm text-fg-2">{r.description}</p>
                <p className="mt-3 text-sm"><span className="font-medium">Recommendation:</span> <span className="text-fg-2">{r.recommendation}</span></p>
              </div>
            ))}
          </div>
        </section>

        <section id="downloads" className="scroll-mt-32 pt-14">
          <h2 className="text-xl font-semibold">Downloads</h2>
          <p className="mb-4 mt-1 text-fg-2">The same files you can generate for your own applications.</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["AI context", [["CLAUDE.md", "kind=context&format=claude"], ["AGENTS.md", "kind=context&format=agents"], ["JSON", "kind=context&format=json"]]],
              ["Recovery package", [["Markdown", "kind=recovery&format=markdown"], ["Printable HTML", "kind=recovery&format=html"], ["JSON", "kind=recovery&format=json"]]],
              ["Change report", [["Markdown", "kind=changes&format=markdown"], ["JSON", "kind=changes&format=json"]]],
              ["Blueprint", [["JSON", "kind=blueprint"]]],
            ].map(([title, links]) => (
              <div key={title as string} className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow)]">
                <h3 className="font-medium">{title as string}</h3>
                <ul className="mt-3 space-y-1.5">{(links as string[][]).map(([l, q]) => <li key={q}><a href={`/api/demo/export?${q}`} className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline"><Download className="size-3.5" />{l}</a></li>)}</ul>
              </div>
            ))}
          </div>
        </section>

        <section id="cost" className="scroll-mt-32 pt-14">
          <h2 className="text-xl font-semibold">Cost planner</h2>
          <p className="mb-4 mt-1 text-fg-2">Try your own numbers. Nothing is saved on our servers.</p>
          <CostSimulator />
        </section>

        <div className="mt-16 rounded-2xl border border-border bg-surface p-8 text-center shadow-[var(--shadow)]">
          <h2 className="text-2xl font-semibold">Ready to see your own app?</h2>
          <p className="mt-2 text-fg-2">Upload a ZIP of your repository. Free for one application.</p>
          <Link href="/register" className={buttonVariants({ size: "lg", className: "mt-6" })}>Analyze Your Application</Link>
        </div>
      </div>
    </ToastProvider>
  );
}
