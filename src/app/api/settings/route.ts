import { z } from "zod";
import { route, body } from "@/lib/api";
import { q } from "@/lib/db";
import { audit } from "@/lib/audit";
export const dynamic = "force-dynamic";
/** Only these user preferences are writable; secrets and infra settings are never stored here. */
const Prefs = z.object({
  timezone: z.string().max(64).refine((tz) => { try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; } }, "Unknown time zone").optional(),
  reducedMotion: z.enum(["system", "on", "off"]).optional(),
  density: z.enum(["comfortable", "compact"]).optional(),
  defaultTimeBasis: z.enum(["occurred", "published", "retrieved"]).optional(),
  hideUnverifiedByDefault: z.boolean().optional(),
  mapLabels: z.boolean().optional(),
  retentionDays: z.number().int().min(1).max(3650).optional(),
}).strict();
export const GET = route({}, async ({ ctx }) => {
  const rows = await q<{ key: string; value: unknown }>(`SELECT key, value FROM settings WHERE workspace_id = $1 AND key LIKE 'pref.%'`, [ctx.workspaceId]);
  return { preferences: Object.fromEntries(rows.map((r) => [r.key.slice(5), r.value])) };
});
export const PUT = route({ write: true, perm: "manage_settings" }, async ({ req, ctx }) => {
  const p = await body(req, Prefs);
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined) continue;
    await q(`INSERT INTO settings (workspace_id, key, value) VALUES ($1,$2,$3) ON CONFLICT (workspace_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [ctx.workspaceId, `pref.${k}`, JSON.stringify(v)]);
  }
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "settings.update", result: Object.keys(p).join(","), mode: ctx.mode });
  return { ok: true };
});
