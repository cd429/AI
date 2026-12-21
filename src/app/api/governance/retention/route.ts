import { route } from "@/lib/api";
import { applyRetention } from "@/modules/governance/service";
export const dynamic = "force-dynamic";
export const POST = route({ write: true, perm: "manage_settings" }, async ({ ctx }) => applyRetention(ctx));
