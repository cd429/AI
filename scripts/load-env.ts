// Minimal .env loader for CLI scripts (Next loads .env itself for the web app).
import { existsSync, readFileSync } from "node:fs";
const file = process.env.NEXAVRYN_ENV_FILE ?? ".env";
if (existsSync(file)) {
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*(#.*)?$/);
    if (!m) continue;
    const [, k, v] = m;
    if (k && process.env[k] === undefined) process.env[k] = v!.replace(/^["']|["']$/g, "");
  }
}
