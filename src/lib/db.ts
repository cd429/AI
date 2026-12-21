import { rootCertificates } from "node:tls";
import pg from "pg";
import { SUPABASE_ROOT_2021_CA } from "./certs/supabase-root-2021";
import { env } from "./env";

// Keep timestamptz as ISO strings to avoid local-time conversions.
pg.types.setTypeParser(1184, (v) => new Date(v).toISOString());
pg.types.setTypeParser(1114, (v) => new Date(v + "Z").toISOString());
pg.types.setTypeParser(20, (v) => Number(v));

declare global {
  var __meridianPool: pg.Pool | undefined;
}

export function pool(): pg.Pool {
  if (!globalThis.__meridianPool) {
    const { connectionString, ssl } = connectionConfig(env().DATABASE_URL);
    globalThis.__meridianPool = new pg.Pool({
      connectionString,
      ssl,
      // Serverless instances each hold their own pool; keep it small so the shared pooler is not exhausted.
      max: process.env.VERCEL ? 3 : 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 15_000,
      application_name: "meridian",
    });
    globalThis.__meridianPool.on("error", () => {
      /* idle client errors are surfaced through health checks */
    });
  }
  return globalThis.__meridianPool;
}

export type Queryable = Pick<pg.PoolClient, "query">;

export async function q<T extends pg.QueryResultRow = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
  client: Queryable = pool(),
): Promise<T[]> {
  const res = await client.query<T>(text, params);
  return res.rows;
}

export async function q1<T extends pg.QueryResultRow = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
  client: Queryable = pool(),
): Promise<T | null> {
  const rows = await q<T>(text, params, client);
  return rows[0] ?? null;
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query("BEGIN");
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export async function closePool() {
  if (globalThis.__meridianPool) {
    await globalThis.__meridianPool.end();
    globalThis.__meridianPool = undefined;
  }
}

/**
 * Loopback databases (local Docker) use plain TCP. Any other host requires TLS with
 * certificate verification against the public roots plus the Supabase root CA.
 * sslmode in the URL is removed so it cannot weaken this setting.
 */
export function connectionConfig(url: string): { connectionString: string; ssl: false | { ca: string[]; rejectUnauthorized: true } } {
  const u = new URL(url);
  const local = ["127.0.0.1", "localhost", "::1", "[::1]"].includes(u.hostname);
  for (const k of ["sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"]) u.searchParams.delete(k);
  return { connectionString: u.toString(), ssl: local ? false : { ca: [...rootCertificates, SUPABASE_ROOT_2021_CA], rejectUnauthorized: true } };
}
