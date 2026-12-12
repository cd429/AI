import { withSystem } from "@/lib/db";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/card";
import { HBarChart, TrendChart } from "@/components/app/charts";
import { billingStatus } from "@/lib/billing";
import { Badge } from "@/components/ui/badge";

export default async function AdminOverview() {
  const m = await withSystem(async (tx) => {
    const one = async (sql: string) => (await tx.query(sql)).rows[0].n as number;
    return {
      users: await one("select count(*)::int as n from users"),
      verified: await one("select count(*)::int as n from users where email_verified_at is not null"),
      suspended: await one("select count(*)::int as n from users where suspended_at is not null"),
      orgs: await one("select count(*)::int as n from organizations"),
      apps: await one("select count(*)::int as n from applications where not is_demo"),
      demoApps: await one("select count(*)::int as n from applications where is_demo"),
      snapshots: await one("select count(*)::int as n from repository_snapshots"),
      scans7: await one("select count(*)::int as n from scan_jobs where created_at > now() - interval '7 days'"),
      failed7: await one("select count(*)::int as n from scan_jobs where status = 'failed' and created_at > now() - interval '7 days'"),
      openSupport: await one("select count(*)::int as n from support_requests where status = 'open'"),
      active7: await one("select count(distinct user_id)::int as n from sessions where last_seen_at > now() - interval '7 days'"),
      plans: (await tx.query("select plan_id as name, count(*)::int as value from subscriptions where status in ('active','trialing','past_due') group by 1 order by 2 desc")).rows,
      signups: (await tx.query("select to_char(d, 'MM-DD') as date, (select count(*)::int from users u where u.created_at::date = d::date) as value from generate_series(now()::date - 29, now()::date, interval '1 day') d")).rows,
      stripeFailures: await one("select count(*)::int as n from stripe_events where error is not null"),
    };
  });
  const billing = billingStatus();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Platform overview</h1>
        <p className="text-sm text-fg-2">Live counts from the production database. No revenue figures are shown here: Stripe is the source of truth for money.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat label="Users" value={m.users} hint={`${m.verified} verified · ${m.suspended} suspended`} />
        <Stat label="Active users (7d)" value={m.active7} />
        <Stat label="Organizations" value={m.orgs} />
        <Stat label="Applications" value={m.apps} hint={`+ ${m.demoApps} demo`} />
        <Stat label="Snapshots" value={m.snapshots} />
        <Stat label="Scans (7d)" value={m.scans7} hint={`${m.failed7} failed`} tone={m.failed7 ? "warning" : "default"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card><CardHeader title="Sign-ups, last 30 days" /><CardBody><TrendChart data={m.signups} /></CardBody></Card>
        <Card><CardHeader title="Organizations by plan" /><CardBody><HBarChart data={m.plans} /></CardBody></Card>
      </div>
      <Card>
        <CardHeader title="Platform health" />
        <CardBody className="flex flex-wrap gap-2 text-sm">
          <Badge tone={billing.mode === "disabled" ? "warning" : billing.mode === "test" ? "accent" : "success"}>Billing: {billing.mode}</Badge>
          <Badge tone={m.stripeFailures ? "critical" : "success"}>Failed Stripe events: {m.stripeFailures}</Badge>
          <Badge tone={m.openSupport ? "warning" : "success"}>Open support requests: {m.openSupport}</Badge>
          <Badge tone={process.env.RESEND_API_KEY ? "success" : "warning"}>Email: {process.env.RESEND_API_KEY ? "Resend configured" : "not configured (console only)"}</Badge>
        </CardBody>
      </Card>
    </div>
  );
}
