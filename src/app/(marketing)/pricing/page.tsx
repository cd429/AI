import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { PLANS } from "@/config/plans";
import { PageIntro } from "@/components/marketing/prose";
import { buttonVariants } from "@/components/ui/button";
import { price } from "@/lib/utils";

export const metadata: Metadata = { title: "Pricing", description: "Simple monthly plans for founders, teams and agencies. Start free." };

export default function PricingPage() {
  const main = PLANS.filter((p) => ["free", "founder", "professional"].includes(p.id));
  const more = PLANS.filter((p) => !["free", "founder", "professional"].includes(p.id));
  return (
    <>
      <PageIntro eyebrow="Pricing" title="Simple plans that grow with you">Start free with one application. Upgrade when you have more to manage. Prices in USD, billed monthly.</PageIntro>
      <div className="mx-auto grid max-w-5xl gap-5 px-4 sm:px-6 md:grid-cols-3">
        {main.map((p) => (
          <div key={p.id} className={`flex flex-col rounded-2xl border bg-surface p-7 shadow-[var(--shadow)] ${p.id === "founder" ? "border-accent ring-1 ring-accent" : "border-border"}`}>
            <div className="flex items-center justify-between"><h2 className="font-semibold">{p.name}</h2>{p.id === "founder" && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">Recommended</span>}</div>
            <div className="mt-4 text-4xl font-semibold tracking-tight">{price(p.priceMonthlyCents ?? 0)}<span className="text-base font-normal text-fg-3">/mo</span></div>
            <p className="mt-2 text-sm text-fg-2">{p.blurb}</p>
            <ul className="mt-6 flex-1 space-y-2.5 text-sm">{p.highlights.map((h) => <li key={h} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-accent" />{h}</li>)}</ul>
            {p.comingSoon.length > 0 && <p className="mt-4 text-xs text-fg-3">Coming soon: {p.comingSoon.join(", ")}</p>}
            <Link href="/register" className={buttonVariants({ variant: p.id === "founder" ? "primary" : "secondary", className: "mt-6" })}>{p.id === "free" ? "Start free" : `Start with ${p.name}`}</Link>
          </div>
        ))}
      </div>
      <div className="mx-auto mt-10 max-w-5xl px-4 sm:px-6">
        <div className="overflow-hidden rounded-2xl border border-border bg-surface">
          {more.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-4 border-b border-border px-6 py-5 last:border-0">
              <div className="min-w-40"><div className="font-semibold">{p.name}</div><div className="text-sm text-fg-3">{p.blurb}</div></div>
              <div className="flex-1 text-sm text-fg-2">{p.highlights.join(" · ")}</div>
              <div className="font-semibold">{p.priceMonthlyCents === null ? "Custom" : `${price(p.priceMonthlyCents)}/mo`}</div>
              <Link href={p.id === "enterprise" ? "/contact?topic=sales" : "/register"} className={buttonVariants({ variant: "secondary", size: "sm" })}>{p.id === "enterprise" ? "Contact us" : "Get started"}</Link>
            </div>
          ))}
        </div>
        <p className="mt-6 pb-20 text-center text-sm text-fg-3">Paid plans are upgraded from inside the app after you sign up. Cancel anytime from the billing portal. Taxes may apply.</p>
      </div>
    </>
  );
}
