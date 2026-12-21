#!/usr/bin/env node
// Starts the database (if Docker is available), applies migrations, then runs the web app and the worker together.
import { spawn, spawnSync } from "node:child_process";

const run = (cmd, args) => spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
if (spawnSync("docker", ["info"], { stdio: "ignore" }).status === 0) run("docker", ["compose", "up", "-d", "db"]);
if (run("pnpm", ["-s", "db:migrate"]).status !== 0) {
  console.error("Migrations failed. Run `pnpm doctor` for details.");
  process.exit(1);
}
const kids = [
  spawn("pnpm", ["-s", "dev:web"], { stdio: "inherit", shell: process.platform === "win32" }),
  spawn("pnpm", ["-s", "worker"], { stdio: "inherit", shell: process.platform === "win32" }),
];
const stop = () => kids.forEach((k) => k.kill("SIGTERM"));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const k of kids) k.on("exit", (code) => { if (code) { stop(); process.exit(code); } });
