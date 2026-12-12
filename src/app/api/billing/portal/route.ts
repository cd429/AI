import { requireOrg, can } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { sameOrigin } from "@/lib/http";
import { getStripe } from "@/lib/billing";
import { env } from "@/lib/env";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin." }, { status: 403 });
  const ctx = await requireOrg();
  const back = (q: string) => Response.redirect(new URL(`/app/billing?${q}`, env.appUrl), 303);
  if (!can(ctx.role, "org.billing")) return back("error=forbidden");
  const stripe = getStripe();
  if (!stripe) return back("error=disabled");
  const customer = await withUser(ctx.user.id, async (tx) => (await tx.query("select stripe_customer_id from subscriptions where organization_id = $1", [ctx.org.id])).rows[0]?.stripe_customer_id);
  if (!customer) return back("error=nocustomer");
  const portal = await stripe.billingPortal.sessions.create({ customer, return_url: `${env.appUrl}/app/billing` });
  return Response.redirect(portal.url, 303);
}
