import "server-only";
import { DEMO_SNAPSHOTS } from "@/demo/snapshots.generated";
import { fromFileMap } from "@/engine/archive";
import { runBlueprint } from "@/engine/blueprint";
import { compareBlueprints } from "@/engine/delta";
import { evaluateRisks } from "@/engine/risk";
import { autoLayout, buildGraph } from "@/engine/graph";
import { CONTEXT_SECTIONS, type ContextInput } from "@/engine/context";
import type { RecoveryInput } from "@/engine/recovery";

/**
 * The public live demo: the synthetic SHIFTZULU snapshots run through the
 * real NX engines on the server. Computed once per server instance.
 * Everything here is SYNTHETIC DEMONSTRATION DATA.
 */
const DEMO_TIME_A = new Date("2026-11-20T15:00:00Z");
const DEMO_TIME_B = new Date("2026-12-04T15:00:00Z");

function compute() {
  const a = runBlueprint(fromFileMap(DEMO_SNAPSHOTS["snapshot-a"]), DEMO_TIME_A);
  const b = runBlueprint(fromFileMap(DEMO_SNAPSHOTS["snapshot-b"]), DEMO_TIME_B);
  const changes = compareBlueprints(a, b);
  const application = {
    name: "SHIFTZULU Demo",
    description: "SYNTHETIC DEMONSTRATION DATA. A fictional security-shift scheduling SaaS used to show NEXAVRYN. Not a real product.",
    productionUrl: null,
    repositoryUrl: null,
    primaryBranch: "main",
    ownerName: null,
    instructions: "",
  };
  const risks = evaluateRisks({
    blueprint: b,
    previous: a,
    application: { ownerName: null, productionUrl: null },
    ownership: [],
    changes: changes.map((c) => ({ key: c.key, severity: c.severity, title: c.title, category: c.category, reviewStatus: "new" })),
  });
  const graph = buildGraph(b);
  const snapshotA = { id: "demo-a", label: "Snapshot A — initial application (synthetic)", createdAt: DEMO_TIME_A.toISOString() };
  const snapshotB = { id: "demo-b", label: "Snapshot B — incident reporting module (synthetic)", createdAt: DEMO_TIME_B.toISOString() };
  const contextInput: ContextInput = {
    application,
    snapshot: snapshotB,
    blueprint: b,
    changes,
    risks,
    sections: CONTEXT_SECTIONS.map((s) => s.id),
    generatedAt: DEMO_TIME_B,
  };
  const recoveryInput: RecoveryInput = { application, snapshot: snapshotB, blueprint: b, ownership: [], risks, generatedAt: DEMO_TIME_B };
  return { a, b, changes, risks, graph, layout: autoLayout(graph), snapshotA, snapshotB, contextInput, recoveryInput, application };
}

let cached: ReturnType<typeof compute> | null = null;
export function getDemo() {
  cached ??= compute();
  return cached;
}
