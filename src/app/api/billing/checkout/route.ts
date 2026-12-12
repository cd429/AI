import { z } from "zod";
import { requireOrg, can } from "@/lib/authz";
import { withSystem, withUser } from "@/lib/db";
import { sameOrigin } from "@/lib/http";
import { audit } from "@/lib/audit";
import { getStripe, priceIdFor } from "@/lib/billing";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";

const back = (path: string) => Response.redirect(new URL(path, env.appUrl), 303);

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin." }, { status: 403 });
  const ctx = await requireOrg();
  if (!can(ctx.role, "org.billing")) return back("/app/billing?error=forbidden");
  const stripe = getStripe();
  if (!stripe) return back("/app/billing?error=disabled");
  const form = await request.formData();
  const plan = z.enum(["founder", "professional", "business", "agency"]).safeParse(form.get("plan"));
  if (!plan.success) return back("/app/billing?error=plan");
  const price = priceIdFor(plan.data);
  if (!price) return back("/app/billing?error=price");
  if (!(await rateLimit(`checkout:${ctx.org.id}`, 10, 600))) return back("/app/billing?error=rate");

  const existing = await withUser(ctx.user.id, async (tx) => (await tx.query("select stripe_customer_id, stripe_subscription_id, status from subscriptions where organization_id = $1", [ctx.org.id])).rows[0]);
  if (existing?.stripe_subscription_id && ["active", "trialing", "past_due"].includes(existing.status)) return back("/app/billing?error=existing");

  let customer = existing?.stripe_customer_id as string | null;
  if (!customer) {
    const c = await stripe.customers.create({ email: ctx.user.email, name: ctx.org.name, metadata: { organization_id: ctx.org.id } });
    customer = c.id;
    await withSystem((tx) => tx.query(
      "insert into subscriptions (organization_id, stripe_customer_id) values ($1, $2) on conflict (organization_id) do update set stripe_customer_id = excluded.stripe_customer_id",
      [ctx.org.id, customer],
    ));
  }
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: ctx.org.id,
    line_items: [{ price, quantity: 1 }],
    subscription_data: { metadata: { organization_id: ctx.org.id } },
    metadata: { organization_id: ctx.org.id, plan: plan.data },
    success_url: `${env.appUrl}/app/billing?checkout=success`,
    cancel_url: `${env.appUrl}/app/billing?checkout=cancelled`,
    allow_promotion_codes: true,
  });
  await withUser(ctx.user.id, (tx) => audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "billing.checkout_started", metadata: { plan: plan.data } }));
  return session.url ? Response.redirect(session.url, 303) : back("/app/billing?error=stripe");
}
