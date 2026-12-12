import type { Metadata } from "next";
import { CHANGELOG } from "@/content/site";
import { PageIntro } from "@/components/marketing/prose";

export const metadata: Metadata = { title: "Changelog" };

export default function ChangelogPage() {
  return (
    <>
      <PageIntro eyebrow="Changelog" title="What's new" />
      <div className="mx-auto max-w-3xl space-y-8 px-4 pb-20 sm:px-6">
        {CHANGELOG.map((c) => (
          <article key={c.version} className="rounded-2xl border border-border bg-surface p-7 shadow-[var(--shadow)]">
            <div className="text-sm text-fg-3"><time dateTime={c.date}>{c.date}</time> · v{c.version}</div>
            <h2 className="mt-1 text-xl font-semibold">{c.title}</h2>
            <ul className="mt-4 list-disc space-y-1.5 pl-5 text-fg-2">{c.items.map((i) => <li key={i}>{i}</li>)}</ul>
          </article>
        ))}
      </div>
    </>
  );
}
