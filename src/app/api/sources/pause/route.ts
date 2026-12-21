import { z } from "zod";
import { route, body } from "@/lib/api";
import { q } from "@/lib/db";
import { audit } from "@/lib/audit";
import { cancelJobs } from "@/modules/jobs/queue";
import { LIVE_WS } from "@/modules/workspace/constants";
export const dynamic = "force-dynamic";
export const POST = route({ write: true, requireAuth: true, perm: "manage_sources" }, async ({ req, ctx }) => {
  const { paused } = await body(req, z.object({ paused: z.boolean() }));
  await q(`INSERT INTO settings (workspace_id, key, value) VALUES ($1,'collection',$2) ON CONFLICT (workspace_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [LIVE_WS, JSON.stringify({ paused })]);
  if (paused) await cancelJobs(LIVE_WS);
  await audit({ workspaceId: LIVE_WS, actor: ctx.actor, action: "collection.pause", result: String(paused), mode: ctx.mode });
  return { paused };
});
