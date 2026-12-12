import type { Metadata } from "next";
import Link from "next/link";
import { brand } from "@/config/brand";
import { MODULES } from "@/content/site";
import { PageIntro } from "@/components/marketing/prose";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Product", description: brand.secondaryTagline };

export default function ProductPage() {
  return (
    <>
      <PageIntro eyebrow="Product" title={brand.secondaryTagline}>{brand.name} turns a repository into a clear, evidence-backed picture of your application: what it is built with, how it connects, what changed and what to do about it.</PageIntro>
      <div className="mx-auto max-w-4xl space-y-4 px-4 pb-20 sm:px-6">
        {MODULES.map((m, i) => (
          <div key={m.id} className="grid gap-4 rounded-2xl border border-border bg-surface p-7 shadow-[var(--shadow)] sm:grid-cols-[48px_1fr]">
            <div className="flex size-10 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent">{i + 1}</div>
            <div><div className="text-xs font-medium text-accent">{m.name}</div><h2 className="mt-1 text-xl font-semibold">{m.short}</h2><p className="mt-2 text-fg-2">{m.body}</p></div>
          </div>
        ))}
        <div className="flex flex-wrap justify-center gap-3 pt-8">
          <Link href="/register" className={buttonVariants({ size: "lg" })}>Analyze Your Application</Link>
          <Link href="/demo" className={buttonVariants({ size: "lg", variant: "secondary" })}>Explore Live Demo</Link>
        </div>
      </div>
    </>
  );
}
