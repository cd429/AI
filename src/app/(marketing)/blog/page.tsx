import type { Metadata } from "next";
import Link from "next/link";
import { POSTS } from "@/content/blog";
import { PageIntro } from "@/components/marketing/prose";

export const metadata: Metadata = { title: "Blog" };

export default function BlogPage() {
  return (
    <>
      <PageIntro eyebrow="Blog" title="Notes on owning software built with AI" />
      <div className="mx-auto max-w-3xl space-y-4 px-4 pb-20 sm:px-6">
        {POSTS.map((p) => (
          <Link key={p.slug} href={`/blog/${p.slug}`} className="block rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow)] hover:border-accent/50">
            <time className="text-sm text-fg-3" dateTime={p.date}>{p.date}</time>
            <h2 className="mt-1 text-lg font-semibold">{p.title}</h2><p className="mt-1 text-fg-2">{p.summary}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
