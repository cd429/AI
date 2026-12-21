import { q, q1, pool } from "@/lib/db";
import { env } from "@/lib/env";
import { LIVE_WS } from "@/modules/workspace/constants";
import { tick } from "./tick";

const MIN_GAP_MS = 10 * 60_000;
const LOCK_KEY = 4710_2026;

/**
 * Hosted deployments have no always-on worker. When the owner opens the live workspace and the last collection
 * pass is older than 10 minutes, run one bounded pass after the response (sources whose cadence elapsed only).
 * A Postgres advisory lock keeps two visits from running it at once. Honest label in Settings: "on visit + daily cron".
 */
export async function maybeCollectOnVisit() {
  if (!env().EXTERNAL_COLLECTION_ENABLED) return { ran: false, reason: "collection disabled" };
  const hb = await q1<{ value: { at?: string } }>(`SELECT value FROM settings WHERE workspace_id = $1 AND key = 'worker_heartbeat'`, [LIVE_WS]);
  if (hb?.value?.at && Date.now() - new Date(hb.value.at).getTime() < MIN_GAP_MS) return { ran: false, reason: "recent" };
  const c = await pool().connect();
  try {
    const got = await c.query<{ ok: boolean }>(`SELECT pg_try_advisory_lock($1) AS ok`, [LOCK_KEY]);
    if (!got.rows[0]?.ok) return { ran: false, reason: "another pass is running" };
    try {
      const r = await tick(14, 40_000);
      await q(`INSERT INTO settings (workspace_id, key, value) VALUES ($1,'collection_trigger',$2) ON CONFLICT (workspace_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [LIVE_WS, JSON.stringify({ at: new Date().toISOString(), via: "on-visit", processed: r.processed })]);
      return { ran: true, processed: r.processed };
    } finally {
      await c.query(`SELECT pg_advisory_unlock($1)`, [LOCK_KEY]);
    }
  } finally {
    c.release();
  }
}
