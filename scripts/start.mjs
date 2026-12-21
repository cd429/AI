#!/usr/bin/env node
// Production-style local start: applies migrations, then runs `next start` and the worker. Requires `pnpm build` first.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

if (!existsSync(".next/BUILD_ID")) {
  console.error("No production build found. Run `pnpm build` first.");
  process.exit(1);
}
if (spawnSync("pnpm", ["-s", "db:migrate"], { stdio: "inherit" }).status !== 0) process.exit(1);
const kids = [spawn("pnpm", ["-s", "start:web"], { stdio: "inherit" }), spawn("pnpm", ["-s", "worker"], { stdio: "inherit" })];
const stop = () => kids.forEach((k) => k.kill("SIGTERM"));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const k of kids) k.on("exit", (code) => { if (code) { stop(); process.exit(code); } });
