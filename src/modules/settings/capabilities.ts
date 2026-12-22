import { q, q1 } from "@/lib/db";
import { env } from "@/lib/env";
import type { RequestContext } from "@/lib/context";
import { trainingAvailable } from "@/lib/context";
import { HOSTED_MODEL, hostedModelConfig } from "@/modules/assistant/hosted-model";
import { localModelStatus } from "@/modules/assistant/local-model";
import { LIVE_WS } from "@/modules/workspace/constants";
import { SCENARIO } from "../../../db/fixtures/harbor-county";

export interface Capabilities {
  mode: RequestContext["mode"];
  synthetic: boolean;
  trainingAvailable: boolean;
  authenticated: boolean;
  scenario: { name: string; now: string; timezone: string; center: [number, number]; bbox: [number, number, number, number] } | null;
  db: "up" | "down";
  worker: { state: "running" | "stale" | "not-seen"; lastHeartbeat: string | null; runtime: "hosted" | "worker" };
  model: { provider: "deterministic" | "local" | "anthropic"; label: string; reachable: boolean; models: string[]; selected: string | null; reason?: string };
  collection: { enabled: boolean; paused: boolean; reason: string };
  map: { provider: string; offline: boolean };
  sources: { total: number; current: number; stale: number; failing: number; disabled: number };
  displayTimezone: string;
}

export async function capabilities(ctx: RequestContext): Promise<Capabilities> {
  let db: "up" | "down" = "up";
  try {
    await q1("SELECT 1");
  } catch {
    db = "down";
  }
  const hb = db === "up" ? await q1<{ value: { at: string } }>(`SELECT value FROM settings WHERE workspace_id = $1 AND key = 'worker_heartbeat'`, [LIVE_WS]) : null;
  const age = hb ? Date.now() - new Date(hb.value.at).getTime() : Infinity;
  const paused = db === "up" ? await q1<{ value: { paused: boolean } }>(`SELECT value FROM settings WHERE workspace_id = $1 AND key = 'collection'`, [LIVE_WS]) : null;
  const prefTz = db === "up" ? await q1<{ value: string }>(`SELECT value FROM settings WHERE workspace_id = $1 AND key = 'pref.timezone'`, [ctx.workspaceId]) : null;
  const st =
    db === "up"
      ? await q<{ s: string; n: number }>(
          `SELECT CASE WHEN NOT enabled THEN 'disabled' WHEN last_status IN ('ok','current') THEN 'current' WHEN last_status IN ('error','timeout','denied','rate-limited') THEN 'failing' ELSE 'stale' END AS s, count(*)::int AS n
             FROM source_configs WHERE workspace_id = $1 GROUP BY 1`,
          [ctx.workspaceId],
        )
      : [];
  const n = (k: string) => st.find((x) => x.s === k)?.n ?? 0;
  const lm = env().MODEL_PROVIDER === "local" ? await localModelStatus() : { reachable: false, models: [] as string[], selected: null as string | null, reason: "Local model not enabled." };
  const hosted = hostedModelConfig();
  const enabled = env().EXTERNAL_COLLECTION_ENABLED;
  return {
    mode: ctx.mode,
    synthetic: ctx.synthetic,
    trainingAvailable: trainingAvailable(),
    authenticated: ctx.authenticated,
    scenario: ctx.mode === "demo" ? { name: SCENARIO.name, now: SCENARIO.now, timezone: SCENARIO.timezone, center: SCENARIO.center, bbox: SCENARIO.bbox } : null,
    db,
    worker: { state: !hb ? "not-seen" : age < (process.env.VERCEL ? 26 * 3600_000 : 120_000) ? "running" : "stale", lastHeartbeat: hb?.value.at ?? null, runtime: process.env.VERCEL ? "hosted" : "worker" },
    model: hosted.enabled
      ? { provider: "anthropic", label: `Hosted model ${HOSTED_MODEL} (opt-in, ${hosted.dailyLimit}/day cap)`, reachable: true, models: [HOSTED_MODEL], selected: HOSTED_MODEL }
      : { provider: lm.selected ? "local" : "deterministic", label: lm.selected ? `Local model ${lm.selected}` : "Search & evidence tools (no AI model)", reachable: lm.reachable, models: lm.models, selected: lm.selected, ...(env().MODEL_PROVIDER === "anthropic" ? { reason: hosted.reason } : lm.reason ? { reason: lm.reason } : {}) },
    collection: { enabled, paused: !!paused?.value?.paused, reason: !enabled ? "EXTERNAL_COLLECTION_ENABLED=false" : paused?.value?.paused ? "Paused in Settings" : "Enabled for approved sources" },
    map: { provider: env().MAP_PROVIDER, offline: env().MAP_PROVIDER === "local" },
    sources: { total: st.reduce((a, b) => a + b.n, 0), current: n("current"), stale: n("stale"), failing: n("failing"), disabled: n("disabled") },
    displayTimezone: prefTz?.value ?? (ctx.mode === "demo" ? SCENARIO.timezone : env().DISPLAY_TIMEZONE),
  };
}
