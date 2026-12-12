import "server-only";
import { Pool, type PoolClient } from "pg";
import { env } from "./env";

// One pool per server instance. On Vercel use the Supabase transaction pooler
// URL (port 6543) and keep max small.
const globalForPool = globalThis as unknown as { __nxPool?: Pool };

function pool(): Pool {
  if (!globalForPool.__nxPool) {
    globalForPool.__nxPool = new Pool({
      connectionString: env.databaseUrl,
      max: Number(process.env.DATABASE_POOL_MAX ?? 5),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 8_000,
      // TLS: verify against DATABASE_CA_CERT (PEM, e.g. Supabase's CA) when provided;
      // otherwise encrypt without certificate verification (documented in SECURITY.md).
      ssl: /sslmode=require|supabase\.(co|com)/.test(env.databaseUrl)
        ? process.env.DATABASE_CA_CERT ? { ca: process.env.DATABASE_CA_CERT.replace(/\\n/g, "\n"), rejectUnauthorized: true } : { rejectUnauthorized: false }
        : undefined,
    });
  }
  return globalForPool.__nxPool;
}

export type Tx = PoolClient;

async function run<T>(settings: Record<string, string>, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("begin");
    for (const [k, v] of Object.entries(settings)) {
      await client.query("select set_config($1, $2, true)", [k, v]);
    }
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Run queries as a signed-in user. Row Level Security limits every query to
 * organisations the user belongs to, regardless of what the query asks for.
 */
export function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("invalid user id");
  return run({ "app.user_id": userId }, fn);
}

/**
 * Trusted server context (sign-in, webhooks, admin metrics). Bypasses tenant
 * policies, so every call site must perform its own authorisation.
 */
export function withSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return run({ "app.system": "on" }, fn);
}

export async function dbHealth(): Promise<boolean> {
  try {
    const c = await pool().connect();
    try {
      await c.query("select 1");
      return true;
    } finally {
      c.release();
    }
  } catch {
    return false;
  }
}
