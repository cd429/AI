import "./load-env";
import { closePool } from "../src/lib/db";
import { seedDemo } from "../src/modules/demo/seed";

const reset = process.argv.includes("--reset");
seedDemo({ reset })
  .then(async (r) => {
    console.log(`  synthetic scenario ${reset ? "reset" : "seeded"}: ${r.records} fixture records in the training workspace`);
    await closePool();
  })
  .catch(async (e) => {
    console.error(`seed failed: ${(e as Error).message}`);
    await closePool();
    process.exit(1);
  });
