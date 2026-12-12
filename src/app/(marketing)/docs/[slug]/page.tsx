import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DOCS, getDoc } from "@/content/docs";
import { Prose } from "@/components/marketing/prose";

export function generateStaticParams() {
  return DOCS.map((d) => ({ slug: d.slug }));
}

export async function generateMetadata({ params }: PageProps<"/docs/[slug]">): Promise<Metadata> {
  const d = getDoc((await params).slug);
  return d ? { title: d.title, description: d.summary } : {};
}

export default async function DocPage({ params }: PageProps<"/docs/[slug]">) {
  const doc = getDoc((await params).slug);
  if (!doc) notFound();
  return (
    <div className="mx-auto grid max-w-5xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[200px_1fr]">
      <nav aria-label="Docs" className="space-y-1 text-sm">
        {DOCS.map((d) => <Link key={d.slug} href={`/docs/${d.slug}`} aria-current={d.slug === doc.slug ? "page" : undefined} className={`block rounded-md px-2 py-1.5 ${d.slug === doc.slug ? "bg-accent-soft font-medium text-accent" : "text-fg-2 hover:text-fg"}`}>{d.title}</Link>)}
      </nav>
      <article>
        <h1 className="text-3xl font-semibold tracking-tight">{doc.title}</h1>
        <p className="mt-2 text-fg-2">{doc.summary}</p>
        <Prose markdown={doc.body} className="mt-6" />
      </article>
    </div>
  );
}
