import { z } from "zod";
import { route, body } from "@/lib/api";
import { q } from "@/lib/db";
import { newId } from "@/lib/ids";
export const dynamic = "force-dynamic";
const V = z.object({
  name: z.string().trim().min(1).max(100),
  view: z.object({
    center: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
    zoom: z.number().min(0).max(22),
    layers: z.array(z.string().max(40)).max(20).default([]),
    filters: z.record(z.string(), z.unknown()).default({}),
    timeBasis: z.enum(["occurred", "published", "retrieved"]).default("occurred"),
  }),
});
export const GET = route({}, async ({ ctx }) => ({ savedViews: await q(`SELECT id, name, view, created_at FROM saved_views WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 100`, [ctx.workspaceId]) }));
export const POST = route({ write: true }, async ({ req, ctx }) => {
  const b = await body(req, V, 32_000);
  const id = newId("sv");
  await q(`INSERT INTO saved_views (id, workspace_id, name, view) VALUES ($1,$2,$3,$4)`, [id, ctx.workspaceId, b.name, JSON.stringify(b.view)]);
  return { id };
});
