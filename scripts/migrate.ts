import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import "./load-env";
import { pool, closePool } from "../src/lib/db";
import { sha256 } from "../src/lib/ids";

export async function migrate(log = console.log) {
  const p = pool();
  await p.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  const dir = join(process.cwd(), "db", "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  let applied = 0;
  for (const f of files) {
    const sql = readFileSync(join(dir, f), "utf8");
    const sum = sha256(sql);
    const prev = await p.query<{ checksum: string }>(`SELECT checksum FROM schema_migrations WHERE name = $1`, [f]);
    if (prev.rows[0]) {
      if (prev.rows[0].checksum !== sum) throw new Error(`Migration ${f} changed after being applied. Write a new migration instead.`);
      continue;
    }
    const c = await p.connect();
    try {
      await c.query("BEGIN");
      await c.query(sql);
      await c.query(`INSERT INTO schema_migrations (name, checksum) VALUES ($1,$2)`, [f, sum]);
      await c.query("COMMIT");
      applied++;
      log(`  applied ${f}`);
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  log(`  migrations up to date (${files.length} total, ${applied} newly applied)`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  migrate()
    .then(() => closePool())
    .catch(async (e) => {
      console.error(`migrate failed: ${(e as Error).message}`);
      await closePool();
      process.exit(1);
    });
}
