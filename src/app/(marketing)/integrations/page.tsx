import type { Metadata } from "next";
import { INTEGRATIONS } from "@/content/site";
import { PageIntro } from "@/components/marketing/prose";

export const metadata: Metadata = { title: "Integrations" };

export default function IntegrationsPage() {
  return (
    <>
      <PageIntro eyebrow="Integrations" title="Works with the stack you already have">NEXAVRYN reads your repository, so it recognises the tools you use without you connecting them.</PageIntro>
      <div className="mx-auto max-w-5xl space-y-10 px-4 pb-20 sm:px-6">
        {INTEGRATIONS.map((g) => (
          <section key={g.group}>
            <h2 className="mb-4 font-semibold">{g.group}{g.group === "Planned" && <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-normal text-fg-3">not available yet</span>}</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {g.items.map((i) => <div key={i.name} className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow)]"><div className="font-medium">{i.name}</div><p className="mt-1 text-sm text-fg-2">{i.body}</p></div>)}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
