#!/usr/bin/env node
// One-command local setup: checks prerequisites, writes .env with generated local secrets,
// starts the loopback-only PostGIS container, applies migrations and seeds the synthetic scenario.
// Never prints secret values.
import { execSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

const ok = (m) => console.log(`  ✓ ${m}`);
const fail = (m, fix) => {
  console.error(`  ✗ ${m}${fix ? `\n    fix: ${fix}` : ""}`);
  process.exit(1);
};
const has = (cmd) => spawnSync(cmd, ["--version"], { stdio: "ignore" }).status === 0;

console.log("NEXAVRYN bootstrap");
const [maj] = process.versions.node.split(".").map(Number);
if (maj < 22) fail(`Node ${process.versions.node} found; Node 22+ is required`, "install Node 22 LTS or newer");
ok(`Node ${process.versions.node}`);
if (!has("pnpm")) fail("pnpm not found", "corepack enable && corepack prepare pnpm@latest --activate");
ok("pnpm present");
if (!has("docker")) fail("Docker not found", "install Docker Desktop or Docker Engine, then re-run pnpm bootstrap");
if (spawnSync("docker", ["info"], { stdio: "ignore" }).status !== 0) fail("Docker is installed but the daemon is not running", "start Docker, then re-run pnpm bootstrap");
ok("Docker daemon reachable");

if (!existsSync(".env")) {
  copyFileSync(".env.example", ".env");
  let env = readFileSync(".env", "utf8");
  env = env.replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${randomBytes(32).toString("base64url")}`);
  writeFileSync(".env", env, { mode: 0o600 });
  ok(".env created from .env.example with a generated session secret");
} else ok(".env already present (left unchanged)");

if (!existsSync("node_modules")) execSync("pnpm install --frozen-lockfile", { stdio: "inherit" });
ok("dependencies installed");

execSync("docker compose up -d db", { stdio: "inherit" });
process.stdout.write("  … waiting for database");
for (let i = 0; i < 60; i++) {
  const r = spawnSync("docker", ["inspect", "-f", "{{.State.Health.Status}}", "meridian-db"], { encoding: "utf8" });
  if (r.stdout.trim() === "healthy") break;
  if (i === 59) fail("database did not become healthy in 60 s", "docker compose logs db");
  process.stdout.write(".");
  spawnSync("sleep", ["1"]);
}
console.log("");
ok("PostGIS container healthy (127.0.0.1 only)");

execSync("pnpm -s db:migrate", { stdio: "inherit" });
execSync("pnpm -s seed:demo", { stdio: "inherit" });
execSync("node scripts/vendor-assets.mjs", { stdio: "inherit" });
console.log(`
Ready. Next:
  pnpm dev        start the web app and worker at http://127.0.0.1:4710
  pnpm doctor     check configuration and health
To set an owner sign-in (needed for public-research mode or remote access):
  OWNER_USERNAME=you OWNER_PASSWORD='a long passphrase' pnpm tsx scripts/set-owner.ts`);
