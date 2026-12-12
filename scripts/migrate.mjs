#!/usr/bin/env node
// Applies db/migrations/*.sql in filename order, once each, inside a transaction.
// Usage: DATABASE_ADMIN_URL=postgres://... node scripts/migrate.mjs
// Optional: NEXAVRYN_APP_DB_PASSWORD sets the login password for role nexavryn_app.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const url = process.env.DATABASE_ADMIN_URL;
if (!url) {
  console.error("DATABASE_ADMIN_URL is not set. See DEPLOYMENT.md.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query(`create table if not exists schema_migrations (
    name text primary key, applied_at timestamptz not null default now())`);
  const dir = path.join(root, "db", "migrations");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  const { rows } = await client.query("select name from schema_migrations");
  const applied = new Set(rows.map((r) => r.name));
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(dir, file), "utf8");
    process.stdout.write(`Applying ${file} ... `);
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("insert into schema_migrations (name) values ($1)", [file]);
      await client.query("commit");
      console.log("done");
    } catch (err) {
      await client.query("rollback");
      console.log("FAILED");
      throw err;
    }
  }
  const pw = process.env.NEXAVRYN_APP_DB_PASSWORD;
  if (pw) {
    if (pw.length < 16) throw new Error("NEXAVRYN_APP_DB_PASSWORD must be at least 16 characters");
    await client.query(`alter role nexavryn_app with login password ${client.escapeLiteral(pw)}`);
    console.log("Set login password for role nexavryn_app.");
  }
  console.log("Migrations complete.");
} finally {
  await client.end();
}
