// Read-only diagnostics. Prints names and states, never secret values.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import "./load-env";
import { closePool, q, q1 } from "../src/lib/db";
import { env } from "../src/lib/env";
import { LIVE_WS } from "../src/modules/workspace/constants";

let problems = 0;
const ok = (m: string) => console.log(`  ✓ ${m}`);
const bad = (m: string, fix: string) => {
  problems++;
  console.log(`  ✗ ${m}\n    fix: ${fix}`);
};

async function main() {
  console.log("NEXAVRYN doctor");
  let e;
  try {
    e = env();
    ok(`configuration valid (mode ${e.APP_MODE}, auth ${e.AUTH_REQUIRED ? "required" : "loopback only"})`);
  } catch (err) {
    bad(`configuration invalid: ${(err as Error).message}`, "compare .env with .env.example");
    return;
  }
  ok(`external collection ${e.EXTERNAL_COLLECTION_ENABLED ? "ENABLED" : "disabled (kill switch off)"}`);
  try {
    const v = await q1<{ pg: string; postgis: string }>(`SELECT current_setting('server_version') AS pg, postgis_lib_version() AS postgis`);
    ok(`database reachable (PostgreSQL ${v?.pg}, PostGIS ${v?.postgis})`);
  } catch (err) {
    bad(`database unreachable: ${(err as Error).message}`, "pnpm db:up, then check DATABASE_URL");
    return;
  }
  const ext = await q<{ extname: string }>(`SELECT extname FROM pg_extension`);
  for (const x of ["postgis", "pg_trgm"]) (ext.some((r) => r.extname === x) ? ok : (m: string) => bad(m, "pnpm db:migrate"))(`extension ${x}${ext.some((r) => r.extname === x) ? "" : " missing"}`);
  const files = readdirSync(join(process.cwd(), "db", "migrations")).filter((f) => f.endsWith(".sql"));
  const applied = await q<{ name: string }>(`SELECT name FROM schema_migrations`).catch(() => []);
  if (applied.length === files.length) ok(`migrations up to date (${files.length})`);
  else bad(`${files.length - applied.length} migration(s) pending`, "pnpm db:migrate");
  const owner = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM users WHERE role = 'owner' AND password_hash IS NOT NULL`).catch(() => null);
  if (owner?.n) ok("owner sign-in configured");
  else if (e.AUTH_REQUIRED) bad("AUTH_REQUIRED is true but no owner password is set", "OWNER_USERNAME=… OWNER_PASSWORD=… pnpm tsx scripts/set-owner.ts");
  else ok("no owner password yet (fine for loopback-only demo)");
  const hb = await q1<{ value: { at: string } }>(`SELECT value FROM settings WHERE workspace_id = $1 AND key = 'worker_heartbeat'`, [LIVE_WS]).catch(() => null);
  if (!hb) console.log("  · worker has not reported yet (start it with pnpm worker or pnpm dev)");
  else {
    const age = (Date.now() - new Date(hb.value.at).getTime()) / 1000;
    (age < 180 ? ok : (m: string) => bad(m, "pnpm worker"))(`worker heartbeat ${Math.round(age)} s ago`);
  }
  const q2 = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM jobs WHERE status IN ('failed','dead')`).catch(() => null);
  if (q2?.n) console.log(`  · ${q2.n} failed job(s) recorded (see Sources page)`);
}

main()
  .catch((err) => bad((err as Error).message, "see docs/OPERATIONS.md"))
  .finally(async () => {
    await closePool();
    console.log(problems ? `\n${problems} problem(s) found.` : "\nAll checks passed.");
    process.exit(problems ? 1 : 0);
  });
