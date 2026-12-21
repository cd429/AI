import { route } from "@/lib/api";
import { env } from "@/lib/env";
import { evaluateRules } from "@/modules/alerts/service";
export const dynamic = "force-dynamic";
export const POST = route({ write: true, rate: { key: "watch-eval", limit: 20, windowSec: 60 } }, async ({ ctx }) => evaluateRules(ctx, env().DISPLAY_TIMEZONE));
