import { route } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { seedDemo } from "@/modules/demo/seed";
export const dynamic = "force-dynamic";
/** Resets only the synthetic training workspace. Public-research data is never touched. */
export const POST = route({ write: true, rate: { key: "demo-reset", limit: 5, windowSec: 60 } }, async ({ ctx }) => {
  if (ctx.mode !== "demo") throw new AppError("forbidden", "Switch to Training mode to reset the demo.");
  const r = await seedDemo({ reset: true });
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "demo.reset", result: "ok", mode: ctx.mode });
  return { ok: true, ...r };
});
