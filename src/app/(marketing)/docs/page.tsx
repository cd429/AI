import type { Metadata } from "next";
import Link from "next/link";
import { DOCS } from "@/content/docs";
import { PageIntro } from "@/components/marketing/prose";

export const metadata: Metadata = { title: "Documentation" };

export default function DocsPage() {
  return (
    <>
      <PageIntro eyebrow="Docs" title="Documentation">Short guides to every part of NEXAVRYN.</PageIntro>
      <div className="mx-auto grid max-w-4xl gap-4 px-4 pb-20 sm:grid-cols-2 sm:px-6">
        {DOCS.map((d) => (
          <Link key={d.slug} href={`/docs/${d.slug}`} className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow)] hover:border-accent/50">
            <h2 className="font-semibold">{d.title}</h2><p className="mt-1 text-sm text-fg-2">{d.summary}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
