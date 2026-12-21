// Restores a backup made by `pnpm backup` into the local database. Replaces current data.
// Usage: pnpm restore <file> --yes
import { spawnSync } from "node:child_process";
import { existsSync, openSync, closeSync } from "node:fs";
import "./load-env";

const file = process.argv[2];
if (!file || !existsSync(file)) {
  console.error("Usage: pnpm restore <backup file> --yes");
  process.exit(1);
}
if (!process.argv.includes("--yes")) {
  console.error(`This replaces all data in the local database with ${file}.\nRe-run with --yes to confirm. Make a fresh backup first if unsure (pnpm backup).`);
  process.exit(1);
}
const fd = openSync(file, "r");
const r = spawnSync("docker", ["exec", "-i", "meridian-db", "pg_restore", "-U", "meridian", "-d", "meridian", "--clean", "--if-exists", "--no-owner"], { stdio: [fd, "inherit", "inherit"] });
closeSync(fd);
if (r.status !== 0) {
  console.error("Restore reported errors (see above). Run pnpm doctor to check the result.");
  process.exit(1);
}
console.log("Restore complete. Run pnpm doctor to verify.");
