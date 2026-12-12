import "server-only";
import { withSystem } from "./db";

/**
 * Fixed-window rate limiter stored in Postgres (no extra service needed).
 * Returns true when the call is allowed.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const k = key.slice(0, 200);
  const { rows } = await withSystem((tx) =>
    tx.query(
      `insert into rate_limits (key, window_start, count) values ($1, now(), 1)
       on conflict (key) do update set
         count = case when rate_limits.window_start < now() - make_interval(secs => $2) then 1 else rate_limits.count + 1 end,
         window_start = case when rate_limits.window_start < now() - make_interval(secs => $2) then now() else rate_limits.window_start end
       returning count`,
      [k, windowSeconds],
    ),
  );
  return rows[0].count <= limit;
}
