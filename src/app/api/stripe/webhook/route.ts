import type Stripe from "stripe";
import { withSystem } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getStripe, planForPrice } from "@/lib/billing";

/**
 * Stripe webhook. Signature-verified, idempotent (stripe_events primary key)
 * and order-safe: subscription updates older than the last applied event are
 * ignored, so out-of-order delivery cannot roll a plan back.
 */
export async function POST(request: Request) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return Response.json({ error: "Billing not configured." }, { status: 503 });
  const signature = request.headers.get("stripe-signature");
  if (!signature) return Response.json({ error: "Missing signature." }, { status: 400 });
  const payload = await request.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(payload, signature, secret);
  } catch {
    return Response.json({ error: "Invalid signature." }, { status: 400 });
  }

  const fresh = await withSystem(async (tx) => {
    const r = await tx.query("insert into stripe_events (id, type) values ($1, $2) on conflict (id) do nothing returning id", [event.id, event.type]);
    if (r.rowCount) return true;
    const prev = await tx.query("select processed_at from stripe_events where id = $1", [event.id]);
    return !prev.rows[0]?.processed_at; // retry events that failed before
  });
  if (!fresh) return Response.json({ received: true, duplicate: true });

  try {
    await withSystem(async (tx) => {
      const eventAt = new Date(event.created * 1000);
      if (event.type === "checkout.session.completed") {
        const s = event.data.object as Stripe.Checkout.Session;
        const orgId = s.client_reference_id ?? s.metadata?.organization_id;
        if (orgId && typeof s.customer === "string") {
          await tx.query(
            `insert into subscriptions (organization_id, stripe_customer_id, stripe_subscription_id) values ($1, $2, $3)
             on conflict (organization_id) do update set stripe_customer_id = excluded.stripe_customer_id, stripe_subscription_id = coalesce(excluded.stripe_subscription_id, subscriptions.stripe_subscription_id)`,
            [orgId, s.customer, typeof s.subscription === "string" ? s.subscription : null],
          );
        }
      } else if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
        const sub = event.data.object as Stripe.Subscription;
        const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
        const orgRow = await tx.query("select organization_id, last_stripe_event_at from subscriptions where stripe_customer_id = $1 or organization_id::text = $2", [customer, sub.metadata?.organization_id ?? ""]);
        const row = orgRow.rows[0];
        if (!row) throw new Error("No organization for this Stripe customer.");
        if (row.last_stripe_event_at && new Date(row.last_stripe_event_at) > eventAt) return; // stale event
        const item = sub.items.data[0];
        const plan = event.type === "customer.subscription.deleted" ? "free" : (planForPrice(item?.price.id) ?? "free");
        const status = event.type === "customer.subscription.deleted" ? "canceled" : sub.status;
        await tx.query(
          `update subscriptions set plan_id = $2, status = $3, stripe_customer_id = $4, stripe_subscription_id = $5,
                  current_period_end = $6, cancel_at_period_end = $7, last_stripe_event_at = $8
            where organization_id = $1`,
          [row.organization_id, plan, status, customer, sub.id, item?.current_period_end ? new Date(item.current_period_end * 1000) : null, sub.cancel_at_period_end, eventAt],
        );
        await audit(tx, { orgId: row.organization_id, actorId: null, action: "billing.subscription_synced", metadata: { plan, status, event: event.type } });
      }
      await tx.query("update stripe_events set processed_at = now(), error = null where id = $1", [event.id]);
    });
  } catch (e) {
    await withSystem((tx) => tx.query("update stripe_events set error = $2 where id = $1", [event.id, String((e as Error).message).slice(0, 500)]));
    return Response.json({ error: "Processing failed." }, { status: 500 });
  }
  return Response.json({ received: true });
}
