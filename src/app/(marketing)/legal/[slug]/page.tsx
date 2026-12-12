import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LEGAL, getLegal } from "@/content/legal";
import { DraftNotice, Prose } from "@/components/marketing/prose";

export function generateStaticParams() {
  return LEGAL.map((l) => ({ slug: l.slug }));
}

export async function generateMetadata({ params }: PageProps<"/legal/[slug]">): Promise<Metadata> {
  const l = getLegal((await params).slug);
  return l ? { title: `${l.title} (draft)` } : {};
}

export default async function LegalPage({ params }: PageProps<"/legal/[slug]">) {
  const doc = getLegal((await params).slug);
  if (!doc) notFound();
  return (
    <article className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">{doc.title}</h1>
      <DraftNotice />
      <Prose markdown={doc.body} />
    </article>
  );
}
