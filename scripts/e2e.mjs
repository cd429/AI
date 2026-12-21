#!/usr/bin/env node
// Runs the browser journey + accessibility scan (tests/e2e/journey.mjs).
// Usage: pnpm test:e2e [baseUrl] [username password]
// Uses a local Playwright install if present, otherwise the official Playwright Docker image.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, copyFileSync } from "node:fs";
import { resolve } from "node:path";

const [base = "http://127.0.0.1:4710", user, pass] = process.argv.slice(2);
const out = resolve("test-results/e2e");
mkdirSync(out, { recursive: true });
const extra = user && pass ? [user, pass] : [];
let r;
if (existsSync("node_modules/playwright") && existsSync("node_modules/@axe-core/playwright")) {
  r = spawnSync("node", ["tests/e2e/journey.mjs", base, out, ...extra], { stdio: "inherit" });
} else {
  const work = resolve("test-results/e2e-runner");
  mkdirSync(work, { recursive: true });
  copyFileSync("tests/e2e/journey.mjs", `${work}/journey.mjs`);
  const install = "npm i --no-save --silent playwright@1.66.1 @axe-core/playwright >/dev/null 2>&1";
  r = spawnSync(
    "docker",
    ["run", "--rm", "--network", "host", "-v", `${work}:/w`, "-v", `${out}:/out`, "-w", "/w", "mcr.microsoft.com/playwright:v1.66.1-noble", "sh", "-c", `[ -d node_modules/playwright ] || ${install}; node journey.mjs "$0" /out "$@"`, base, ...extra],
    { stdio: "inherit" },
  );
}
console.log(`Screenshots and results.json: ${out}`);
process.exit(r.status ?? 1);
