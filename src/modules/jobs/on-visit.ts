import { q1, pool } from "@/lib/db";
import { env } from "@/lib/env";
import { LIVE_WS } from "@/modules/workspace/constants";
import { refreshAllSources } from "./refresh-all";

const MIN_GAP_MS = 30 * 60_000;
const LOCK_KEY = 4710_2026;

/**
 * Hosted deployments have no always-on worker. When the owner opens the live workspace and the last collection
 * pass is older than 30 minutes, pull every approved source once after the response (backoff windows respected).
 * A Postgres advisory lock keeps two visits from running it at once. Honest label in Settings: "on visit + daily cron".
 */
export async function maybeCollectOnVisit() {
  if (!env().EXTERNAL_COLLECTION_ENABLED) return { ran: false, reason: "collection disabled" };
  const hb = await q1<{ value: { at?: string } }>(`SELECT value FROM settings WHERE workspace_id = $1 AND key = 'collection_trigger'`, [LIVE_WS]);
  if (hb?.value?.at && Date.now() - new Date(hb.value.at).getTime() < MIN_GAP_MS) return { ran: false, reason: "recent" };
  const c = await pool().connect();
  try {
    const got = await c.query<{ ok: boolean }>(`SELECT pg_try_advisory_lock($1) AS ok`, [LOCK_KEY]);
    if (!got.rows[0]?.ok) return { ran: false, reason: "another pass is running" };
    try {
      const r = await refreshAllSources("schedule", 12_000);
      return { ran: true, processed: r.sources.length };
    } finally {
      await c.query(`SELECT pg_advisory_unlock($1)`, [LOCK_KEY]);
    }
  } finally {
    c.release();
  }
}
