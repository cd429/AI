import type { Metadata } from "next";
import { Check } from "lucide-react";
import { can, requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { scansThisMonth } from "@/lib/data/scans";
import { billingStatus, priceIdFor } from "@/lib/billing";
import { PLANS } from "@/config/plans";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatDate, money, price } from "@/lib/utils";

export const metadata: Metadata = { title: "Billing" };

const ERRORS: Record<string, string> = {
  forbidden: "Only the organization owner can manage billing.",
  disabled: "Billing is not configured on this deployment.",
  plan: "Unknown plan.",
  price: "This plan has no Stripe price configured yet.",
  rate: "Too many checkout attempts. Try again shortly.",
  existing: "This organization already has an active subscription. Use the billing portal to change plans.",
  nocustomer: "No Stripe customer exists for this organization yet.",
  stripe: "Stripe did not return a checkout URL. Try again.",
};

export default async function BillingPage({ searchParams }: PageProps<"/app/billing">) {
  const ctx = await requireOrg();
  const sp = await searchParams;
  const status = billingStatus();
  const isOwner = can(ctx.role, "org.billing");
  const usage = await withUser(ctx.user.id, async (tx) => {
    const sub = (await tx.query("select plan_id, status, stripe_customer_id, current_period_end, cancel_at_period_end from subscriptions where organization_id = $1", [ctx.org.id])).rows[0];
    const apps = (await tx.query("select count(*)::int as n from applications where organization_id = $1 and status = 'active' and not is_demo", [ctx.org.id])).rows[0].n;
    const members = (await tx.query("select count(*)::int as n from organization_members where organization_id = $1", [ctx.org.id])).rows[0].n;
    return { sub, apps, members, scans: await scansThisMonth(tx, ctx.org.id) };
  });
  const limits = ctx.plan.limits;
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader title="Billing" description={`Plan and usage for ${ctx.org.name}`} crumbs={[{ href: "/app", label: "Command Center" }, { label: "Billing" }]} />

      {status.mode === "disabled" && (
        <div role="note" className="rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm">
          <strong>Development mode: billing is not configured.</strong> {status.reason} Paid plans cannot be purchased on this deployment; all organizations use their recorded plan (Free by default). See DEPLOYMENT.md to connect Stripe in test mode.
        </div>
      )}
      {status.mode === "test" && <div role="note" className="rounded-lg border border-accent/40 bg-accent-soft px-4 py-3 text-sm"><strong>Stripe test mode.</strong> Use Stripe test cards (for example 4242 4242 4242 4242). No real charges are made.</div>}
      {error && <p role="alert" className="rounded-md border border-critical/40 bg-critical-soft px-3 py-2 text-sm text-critical">{error}</p>}
      {sp.checkout === "success" && <p role="status" className="rounded-md border border-success/40 bg-success-soft px-3 py-2 text-sm text-success">Checkout complete. Your plan updates as soon as Stripe confirms the subscription (usually a few seconds).</p>}

      <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
        <Card>
          <CardHeader title="Current plan" action={<Badge tone="accent">{ctx.plan.name}</Badge>} />
          <CardBody className="space-y-2 text-sm text-fg-2">
            <p>{ctx.plan.priceMonthlyCents === null ? "Custom pricing" : ctx.plan.priceMonthlyCents === 0 ? "Free" : `${money(ctx.plan.priceMonthlyCents)} per month`}</p>
            <p>Status: <span className="text-fg">{ctx.subscriptionStatus}</span>{usage.sub?.cancel_at_period_end ? " · cancels at period end" : ""}</p>
            {usage.sub?.current_period_end && <p>Current period ends {formatDate(usage.sub.current_period_end)}</p>}
            {status.enabled && isOwner && usage.sub?.stripe_customer_id && (
              <form action="/api/billing/portal" method="post"><Button size="sm" variant="secondary">Manage billing in Stripe</Button></form>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Usage" description="Demo applications and demo scans do not count." />
          <CardBody className="space-y-3">
            <UsageBar label="Applications" used={usage.apps} limit={limits.applications} />
            <UsageBar label="Scans this month" used={usage.scans} limit={limits.scansPerMonth} />
            <UsageBar label="Members" used={usage.members} limit={limits.members} />
            <p className="text-xs text-fg-3">Snapshots retained per application: {limits.snapshotsRetained}</p>
          </CardBody>
        </Card>
      </div>

      <section aria-labelledby="plans-h">
        <h2 id="plans-h" className="mb-3 text-base font-semibold">Plans</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {PLANS.map((p) => {
            const current = p.id === ctx.plan.id;
            const purchasable = p.selfServe && p.priceMonthlyCents && status.enabled && !!priceIdFor(p.id) && isOwner && !current;
            return (
              <Card key={p.id} className={current ? "border-accent" : undefined}>
                <CardBody className="flex h-full flex-col gap-3">
                  <div className="flex items-center justify-between"><h3 className="font-semibold">{p.name}</h3>{current && <Badge tone="accent">Current</Badge>}</div>
                  <div className="font-mono text-2xl font-semibold">{p.priceMonthlyCents === null ? "Custom" : price(p.priceMonthlyCents)}<span className="text-sm font-normal text-fg-3">{p.priceMonthlyCents ? "/mo" : ""}</span></div>
                  <p className="text-sm text-fg-2">{p.blurb}</p>
                  <ul className="flex-1 space-y-1 text-sm">{p.highlights.map((h) => <li key={h} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" />{h}</li>)}</ul>
                  {p.comingSoon.length > 0 && <p className="text-xs text-fg-3">Planned: {p.comingSoon.join(", ")}</p>}
                  {p.id === "enterprise" ? (
                    <a href="/contact?topic=sales" className={buttonVariants({ variant: "secondary", size: "sm" })}>Contact sales</a>
                  ) : purchasable ? (
                    <form action="/api/billing/checkout" method="post"><input type="hidden" name="plan" value={p.id} /><Button size="sm" className="w-full">Upgrade to {p.name}</Button></form>
                  ) : current ? null : (
                    <p className="text-xs text-fg-3">{!isOwner ? "Only the owner can change plans." : !status.enabled ? "Checkout unavailable: billing not configured." : p.priceMonthlyCents ? "Stripe price not configured for this plan." : "Downgrade via the billing portal."}</p>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs"><span className="text-fg-2">{label}</span><span className="font-mono tabular-nums">{used.toLocaleString()} / {limit.toLocaleString()}</span></div>
      <div className="h-1.5 rounded-full bg-surface-2" role="progressbar" aria-label={label} aria-valuenow={used} aria-valuemax={limit}><div className={`h-full rounded-full ${pct >= 100 ? "bg-critical" : pct >= 80 ? "bg-warning" : "bg-accent"}`} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
