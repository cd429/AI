// Logical backup of the local database to ./data/backups/meridian-<timestamp>.dump (pg_dump custom format).
// Uses pg_dump inside the meridian-db container, so no local Postgres client is needed.
import { spawnSync } from "node:child_process";
import { mkdirSync, openSync, closeSync, statSync } from "node:fs";
import { join } from "node:path";
import "./load-env";

const dir = join(process.env.DATA_DIR ?? "./data", "backups");
mkdirSync(dir, { recursive: true });
const file = join(dir, `meridian-${new Date().toISOString().replace(/[:.]/g, "-")}.dump`);
const fd = openSync(file, "w", 0o600);
const r = spawnSync("docker", ["exec", "meridian-db", "pg_dump", "-U", "meridian", "-d", "meridian", "-Fc", "--no-owner"], { stdio: ["ignore", fd, "inherit"] });
closeSync(fd);
if (r.status !== 0) {
  console.error("Backup failed. Is the meridian-db container running? (pnpm db:up)");
  process.exit(1);
}
console.log(`Backup written: ${file} (${Math.round(statSync(file).size / 1024)} KB)`);
console.log("Restore with: pnpm restore <file>");
