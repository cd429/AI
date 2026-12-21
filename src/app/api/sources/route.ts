import { route } from "@/lib/api";
import { q } from "@/lib/db";
import { REGISTRY } from "@/modules/sources/registry";
import { providerProfile } from "@/modules/sources/profile";
export const dynamic = "force-dynamic";
/** Honest per-source state derived from config + last runs; never a blanket "operational". */
export const GET = route({}, async ({ ctx }) => {
  const cfgs = await q<Record<string, unknown> & { source_id: string }>(`SELECT * FROM source_configs WHERE workspace_id = $1`, [ctx.workspaceId]);
  const runs = await q<{ source_id: string; status: string; started_at: string; fetched: number; inserted: number; updated: number; quarantined: number; error_msg: string | null }>(
    `SELECT DISTINCT ON (source_id) source_id, status, started_at, fetched, inserted, updated, quarantined, error_msg FROM connector_runs WHERE workspace_id = $1 ORDER BY source_id, started_at DESC`,
    [ctx.workspaceId],
  );
  const quarantine = await q<{ source_id: string; n: number }>(`SELECT source_id, count(*)::int AS n FROM quarantine WHERE workspace_id = $1 GROUP BY 1`, [ctx.workspaceId]);
  return REGISTRY.filter((m) => (ctx.mode === "demo" ? true : m.tier !== "fixture")).map((m) => {
    const c = cfgs.find((x) => x.source_id === m.id) as { simulated_outage?: boolean; enabled?: boolean; approved_at?: string | null; last_success_at?: string | null; last_attempt_at?: string | null; last_status?: string | null; newest_upstream_at?: string | null; last_error_msg?: string | null; item_count?: number | null; next_eligible_at?: string | null; consecutive_failures?: number | null } | undefined;
    const inMode = (m.modes as readonly string[]).includes(ctx.mode);
    const profile = providerProfile(m, process.env);
    let state: string;
    if (!inMode) state = ctx.mode === "demo" ? "Not used in training mode" : "Training only";
    else if (!m.runnable || !profile.credentialsConfigured) state = "Not Connected";
    else if (m.tier === "fixture") state = c?.simulated_outage ? "Cached (simulated outage)" : m.id === "fx-harbor-radio" ? "Error" : !c?.enabled ? "Disabled" : "Current (fixture)";
    else if (!c?.approved_at) state = "Needs approval";
    else if (!c.enabled) state = "Disabled";
    else if (!c.last_success_at && !c.last_attempt_at) state = "Awaiting first fetch";
    else if (c.last_status === "rate-limited") state = "Rate limited";
    else if (["error", "timeout", "denied"].includes(c.last_status ?? "") && c.last_success_at) state = "Degraded";
    else if (["error", "timeout", "denied"].includes(c.last_status ?? "")) state = "Error";
    else {
      const age = (Date.now() - new Date(c.last_success_at ?? 0).getTime()) / 1000;
      state = age <= m.cadenceSec * 2 ? "Current" : age <= m.staleAfterSec ? "Recent" : "Stale";
    }
    const availability = state === "Not Connected" ? (m.reviewState === "unsupported" ? "Unsupported by design" : "Unavailable") : /^(Current|Recent|Current \(fixture\))$/.test(state) ? "Available" : /Degraded|Rate|Stale|Cached/.test(state) ? "Degraded" : /Error/.test(state) ? "Down" : state === "Disabled" || state === "Needs approval" ? "Off" : "Unknown until first fetch";
    return { manifest: m, profile, availability, inMode, state, config: c ? { enabled: c.enabled, approvedAt: c.approved_at, simulatedOutage: c.simulated_outage, lastAttemptAt: c.last_attempt_at, lastSuccessAt: c.last_success_at, newestUpstreamAt: c.newest_upstream_at, lastStatus: c.last_status, lastError: c.last_error_msg, itemCount: c.item_count, nextEligibleAt: c.next_eligible_at, consecutiveFailures: c.consecutive_failures } : null, lastRun: runs.find((r) => r.source_id === m.id) ?? null, quarantined: quarantine.find((x) => x.source_id === m.id)?.n ?? 0 };
  });
});
