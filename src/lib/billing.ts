import "server-only";
import Stripe from "stripe";
import { PLANS, type PlanId } from "@/config/plans";

/**
 * Stripe is optional. Without STRIPE_SECRET_KEY the app runs in a clearly
 * labelled "billing not configured" development mode. Live keys are refused
 * unless STRIPE_ALLOW_LIVE=true is set deliberately (founder approval).
 */
export function billingStatus(): { enabled: boolean; mode: "disabled" | "test" | "live"; reason?: string } {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return { enabled: false, mode: "disabled", reason: "STRIPE_SECRET_KEY is not set." };
  if (key.startsWith("sk_live_") || key.startsWith("rk_live_")) {
    return process.env.STRIPE_ALLOW_LIVE === "true" ? { enabled: true, mode: "live" } : { enabled: false, mode: "disabled", reason: "A live Stripe key is configured but STRIPE_ALLOW_LIVE is not 'true'." };
  }
  return { enabled: true, mode: "test" };
}

let client: Stripe | null = null;
export function getStripe(): Stripe | null {
  if (!billingStatus().enabled) return null;
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY!, { appInfo: { name: "NEXAVRYN" } });
  return client;
}

export function priceIdFor(plan: PlanId): string | null {
  const p = PLANS.find((x) => x.id === plan);
  return p?.stripePriceEnv ? (process.env[p.stripePriceEnv] ?? null) : null;
}

export function planForPrice(priceId: string | null | undefined): PlanId | null {
  if (!priceId) return null;
  for (const p of PLANS) if (p.stripePriceEnv && process.env[p.stripePriceEnv] === priceId) return p.id;
  return null;
}
