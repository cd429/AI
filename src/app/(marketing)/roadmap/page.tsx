import type { Metadata } from "next";
import { ROADMAP } from "@/content/site";
import { PageIntro } from "@/components/marketing/prose";

export const metadata: Metadata = { title: "Roadmap" };

export default function RoadmapPage() {
  return (
    <>
      <PageIntro eyebrow="Roadmap" title="Where we're headed">Plans change as we learn from customers. Nothing here is a commitment or available yet.</PageIntro>
      <div className="mx-auto grid max-w-5xl gap-5 px-4 pb-20 sm:px-6 md:grid-cols-3">
        {ROADMAP.map((r) => (
          <div key={r.stage} className="rounded-2xl border border-border bg-surface p-7 shadow-[var(--shadow)]">
            <h2 className="font-semibold text-accent">{r.stage}</h2>
            <ul className="mt-4 space-y-2 text-sm text-fg-2">{r.items.map((i) => <li key={i}>{i}</li>)}</ul>
          </div>
        ))}
      </div>
    </>
  );
}
