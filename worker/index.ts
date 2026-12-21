import "../scripts/load-env";
import { env } from "../src/lib/env";
import { closePool } from "../src/lib/db";
import { tick } from "../src/modules/jobs/tick";

let stopping = false;
async function main() {
  if (!env().WORKER_ENABLED) {
    console.log("[worker] WORKER_ENABLED=false — exiting");
    return;
  }
  console.log(`[worker] started; external collection ${env().EXTERNAL_COLLECTION_ENABLED ? "ENABLED" : "disabled"}`);
  while (!stopping) {
    try {
      const r = await tick(10, 30_000);
      if (r.processed) console.log(`[worker] processed ${r.processed} job(s)`);
    } catch (e) {
      console.error(`[worker] tick failed: ${(e as Error).message.slice(0, 200)}`);
    }
    await new Promise((res) => setTimeout(res, 5000));
  }
  await closePool();
}
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { stopping = true; console.log("[worker] stopping after current tick"); });
main();
