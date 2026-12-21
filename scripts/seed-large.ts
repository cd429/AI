// Performance fixture: adds N synthetic records (default 10000) to the TRAINING workspace only.
// Every record is fictional and labeled synthetic. Remove them with `pnpm demo:reset`.
// Usage: pnpm seed:large [count]
import "./load-env";
import { closePool } from "../src/lib/db";
import type { Candidate } from "../src/lib/types";
import { seedDemo } from "../src/modules/demo/seed";
import { upsertCandidates } from "../src/modules/ingest/pipeline";
import { REGISTRY } from "../src/modules/sources/registry";
import { DEMO_WS } from "../src/modules/workspace/constants";

const N = Math.min(Number(process.argv[2] ?? 10000) || 10000, 100000);
const SOURCES = ["fx-coastline-wire", "fx-harbor-ledger", "fx-bayside-courier", "fx-community"];
const TOPICS = ["road works", "ferry timetable", "park maintenance", "water main", "school notice", "market day", "storm drain", "bridge inspection"];

// Deterministic PRNG so runs are reproducible.
let s = 42;
const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);

async function main() {
  await seedDemo();
  const t0 = Date.now();
  const base = Date.parse("2026-12-14T00:00:00Z");
  for (const sourceId of SOURCES) {
    const m = REGISTRY.find((x) => x.id === sourceId)!;
    const per = Math.ceil(N / SOURCES.length);
    for (let off = 0; off < per; off += 500) {
      const batch: Candidate[] = [];
      for (let i = off; i < Math.min(per, off + 500); i++) {
        const topic = TOPICS[Math.floor(rnd() * TOPICS.length)]!;
        const t = new Date(base + rnd() * 7 * 86400_000).toISOString();
        const lon = -72.1 + rnd() * 0.55, lat = 31.22 + rnd() * 0.38;
        batch.push({
          externalId: `large-${sourceId}-${i}`,
          canonicalUrl: `https://example.invalid/${sourceId}/large/${i}`,
          publisher: m.name,
          sourceType: sourceId === "fx-community" ? "community" : "publisher",
          category: "general",
          title: `Training item ${i}: ${topic} update`,
          excerpt: `Fictional ${topic} note generated for load testing. Not real.`,
          language: "en",
          publishedAt: t,
          sourceUpdatedAt: null,
          occurredStart: t,
          occurredEnd: null,
          occurredPrecision: "approximate",
          sourceTimezone: null,
          originalTimeText: null,
          locationType: "approximate",
          locationLabel: "Harbor Island (fictional)",
          locationSupport: "generated",
          precisionM: 2000,
          geometry: { type: "Point", coordinates: [lon, lat] },
          evidenceState: "reported",
          severity: "unassessed",
          severityBasis: null,
          syndicationGroup: null,
          rawMeta: { generated: true },
        });
      }
      await upsertCandidates(DEMO_WS, sourceId, batch, { synthetic: true, rights: m.rights });
    }
  }
  console.log(`Added ~${N} synthetic records to the training workspace in ${((Date.now() - t0) / 1000).toFixed(1)} s. Remove with pnpm demo:reset.`);
}

main()
  .catch((e) => {
    console.error(`seed-large failed: ${(e as Error).message}`);
    process.exitCode = 1;
  })
  .finally(() => closePool());
