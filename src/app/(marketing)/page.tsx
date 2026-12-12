import Link from "next/link";
import { ArrowRight, Check, FileArchive, ScanSearch, ShieldCheck } from "lucide-react";
import { brand } from "@/config/brand";
import { getDemo } from "@/lib/demo";
import { FAQ, MODULES, PRINCIPLES } from "@/content/site";
import { buttonVariants } from "@/components/ui/button";
import { SeverityBadge } from "@/components/ui/badge";

export default function HomePage() {
  const demo = getDemo();
  const topChanges = demo.changes.slice(0, 5);
  return (
    <>
      <section className="relative overflow-hidden">
        <div className="grid-bg pointer-events-none absolute inset-0" aria-hidden />
        <div className="relative mx-auto max-w-4xl px-4 pb-16 pt-20 text-center sm:px-6 sm:pt-28">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-fg-2 shadow-[var(--shadow)]">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden />{brand.category}
          </p>
          <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-6xl">{brand.tagline}</h1>
          <p className="mx-auto mt-5 max-w-2xl text-pretty text-lg text-fg-2">Understand, monitor, maintain and recover every software application you build with AI.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/register" className={buttonVariants({ size: "lg" })}>Analyze Your Application<ArrowRight /></Link>
            <Link href="/demo" className={buttonVariants({ size: "lg", variant: "secondary" })}>Explore Live Demo</Link>
          </div>
          <p className="mt-5 text-sm text-fg-3">Free plan · No credit card · Your code is never run</p>
        </div>

        <div className="relative mx-auto max-w-5xl px-4 pb-20 sm:px-6">
          <div className="rounded-2xl border border-border bg-surface p-2 shadow-xl shadow-black/5">
            <div className="rounded-xl border border-border bg-bg">
              <div className="flex items-center justify-between border-b border-border px-5 py-3">
                <div className="text-sm font-medium">SHIFTZULU Demo <span className="ml-2 rounded-full bg-warning-soft px-2 py-0.5 text-xs text-warning">synthetic demo data</span></div>
                <span className="hidden text-xs text-fg-3 sm:inline">Real engine output</span>
              </div>
              <div className="grid gap-px bg-border sm:grid-cols-3">
                {[["Technologies detected", demo.b.technologies.length], ["Changes since last snapshot", demo.changes.length], ["Open risks", demo.risks.length]].map(([l, v]) => (
                  <div key={l} className="bg-bg px-5 py-4"><div className="text-xs text-fg-3">{l}</div><div className="mt-1 text-2xl font-semibold">{v}</div></div>
                ))}
              </div>
              <ul className="divide-y divide-border border-t border-border text-left">
                {topChanges.map((c) => (
                  <li key={c.key} className="flex items-center gap-3 px-5 py-3 text-sm"><SeverityBadge severity={c.severity} /><span className="truncate">{c.title}</span></li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-border bg-bg-2">
        <div className="mx-auto max-w-5xl px-4 py-20 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-semibold tracking-tight">AI writes code faster than anyone can keep track of it</h2>
            <p className="mt-4 text-fg-2">You shipped. But do you know which services your app depends on, which secrets it needs, what changed last week, or how you would restore it? {brand.name} gives you that picture, from your own repository.</p>
          </div>
          <div className="mt-14 grid gap-10 sm:grid-cols-3">
            {[
              { icon: FileArchive, title: "1. Upload a ZIP", body: "Download your repository as a ZIP (on GitHub: Code → Download ZIP) and drop it in." },
              { icon: ScanSearch, title: "2. Get the full picture", body: "In seconds you get a blueprint, an architecture map and a list of risks, each with the evidence behind it." },
              { icon: ShieldCheck, title: "3. Stay in control", body: "Upload again after changes to see exactly what moved, and keep your AI context and recovery plan current." },
            ].map((s) => (
              <div key={s.title}>
                <s.icon className="size-6 text-accent" aria-hidden />
                <h3 className="mt-4 font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm text-fg-2">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight">Everything you need to own your software</h2>
          <p className="mt-4 text-fg-2">Seven tools, one place. All of them work today.</p>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((m) => (
            <div key={m.id} className="rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow)]">
              <div className="text-xs font-medium text-accent">{m.name}</div>
              <h3 className="mt-2 font-semibold">{m.short}</h3>
              <p className="mt-2 text-sm text-fg-2">{m.body}</p>
            </div>
          ))}
          <Link href="/features" className="group flex flex-col justify-center rounded-xl border border-dashed border-border-strong p-6 text-sm text-fg-2 hover:border-accent hover:text-fg">
            See all features<ArrowRight className="mt-2 size-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </section>

      <section className="border-y border-border bg-bg-2">
        <div className="mx-auto grid max-w-5xl gap-10 px-4 py-20 sm:px-6 md:grid-cols-[1fr_1.3fr]">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">Built to be trusted with your code</h2>
            <p className="mt-4 text-fg-2">We designed {brand.name} around one idea: you should be able to understand your app without giving it away.</p>
            <Link href="/security" className={buttonVariants({ variant: "secondary", className: "mt-6" })}>How we handle your data</Link>
          </div>
          <ul className="space-y-5">
            {PRINCIPLES.map((p) => (
              <li key={p.title} className="flex gap-3">
                <Check className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
                <div><div className="font-medium">{p.title}</div><p className="mt-1 text-sm text-fg-2">{p.body}</p></div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
        <h2 className="text-center text-3xl font-semibold tracking-tight">Questions</h2>
        <div className="mt-10 divide-y divide-border rounded-xl border border-border bg-surface">
          {FAQ.map((f) => (
            <details key={f.q} className="group px-5 py-4">
              <summary className="cursor-pointer list-none font-medium [&::-webkit-details-marker]:hidden">{f.q}</summary>
              <p className="mt-2 text-sm text-fg-2">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="px-4 pb-24 sm:px-6">
        <div className="mx-auto max-w-4xl rounded-2xl bg-accent px-6 py-14 text-center text-accent-fg">
          <h2 className="text-3xl font-semibold tracking-tight">See your application clearly</h2>
          <p className="mx-auto mt-3 max-w-xl opacity-90">Start free with one application. Or explore the demo first, no account needed.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/register" className="inline-flex h-11 items-center gap-2 rounded-lg bg-white px-6 font-medium text-[#1f1d5c] hover:bg-white/90">Analyze Your Application<ArrowRight className="size-4" /></Link>
            <Link href="/demo" className="inline-flex h-11 items-center rounded-lg border border-white/40 px-6 font-medium hover:bg-white/10">Explore Live Demo</Link>
          </div>
        </div>
      </section>
    </>
  );
}
