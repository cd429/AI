import { describe, expect, it } from "vitest";
import { DEMO_SNAPSHOTS } from "@/demo/snapshots.generated";
import { fromFileMap } from "@/engine/archive";
import { runBlueprint } from "@/engine/blueprint";
import { compareBlueprints } from "@/engine/delta";
import { evaluateRisks } from "@/engine/risk";
import { CONTEXT_SECTIONS, renderContext } from "@/engine/context";
import { buildRecoveryData, renderRecoveryHtml, renderRecoveryMarkdown } from "@/engine/recovery";
import { DEFAULT_ASSUMPTIONS, scenarios, simulate } from "@/engine/cost";
import { renderChangeReportMarkdown } from "@/engine/report";

const T = new Date("2026-01-01T00:00:00Z");
const a = runBlueprint(fromFileMap(DEMO_SNAPSHOTS["snapshot-a"]), T);
const b = runBlueprint(fromFileMap(DEMO_SNAPSHOTS["snapshot-b"]), T);
const changes = compareBlueprints(a, b);
const risks = evaluateRisks({ blueprint: b, previous: a, application: { ownerName: null, productionUrl: null }, ownership: [] });
const app = { name: "Demo <script>", description: "d", productionUrl: null, repositoryUrl: null, primaryBranch: "main", ownerName: null, instructions: "Never edit migrations." };
const snapshot = { id: "s", label: "B", createdAt: T.toISOString() };

describe("NX Context", () => {
  const input = { application: app, snapshot, blueprint: b, changes, risks, sections: CONTEXT_SECTIONS.map((s) => s.id), generatedAt: T };
  it("renders all formats and never includes secret values", () => {
    for (const f of ["claude", "agents", "markdown", "json"] as const) {
      const out = renderContext(input, f);
      expect(out.content.length).toBeGreaterThan(200);
      expect(out.content).not.toMatch(/sk_(live|test)_[A-Za-z0-9]{8}/);
    }
    expect(renderContext(input, "claude").filename).toBe("CLAUDE.md");
    expect(renderContext(input, "agents").filename).toBe("AGENTS.md");
    expect(JSON.parse(renderContext(input, "json").content).instructions).toBe("Never edit migrations.");
  });
  it("respects section selection", () => {
    const json = JSON.parse(renderContext({ ...input, sections: ["stack"] }, "json").content);
    expect(json.stack.length).toBeGreaterThan(0);
    expect(json.environment).toBeUndefined();
    expect(json.risks).toBeUndefined();
  });
});

describe("NX Continuity", () => {
  const input = { application: app, snapshot, blueprint: b, ownership: [], risks, generatedAt: T };
  it("marks missing information honestly", () => {
    const d = buildRecoveryData(input);
    expect(d.scenarios).toHaveLength(9);
    expect(d.scenarios.every((s) => s.status !== "tested")).toBe(true);
    expect(d.missing).toContain("Application owner");
  });
  it("marks a service tested only with a recorded test date", () => {
    const d = buildRecoveryData({ ...input, ownership: [{ serviceKey: "supabase", accountOwner: "C", responsiblePerson: null, dashboardUrl: null, billingResponsibility: null, renewalDate: null, supportContact: null, recoveryNotes: "PITR enabled", recoveryTestedAt: "2026-01-01" }] });
    expect(d.scenarios.find((s) => s.id === "database_restore")?.status).toBe("tested");
  });
  it("escapes HTML output", () => {
    const html = renderRecoveryHtml(input);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(renderRecoveryMarkdown(input)).toMatch(/Recovery/);
  });
});

describe("NX Cost", () => {
  it("computes in whole cents", () => {
    const r = simulate(DEFAULT_ASSUMPTIONS);
    expect(r.mrrCents).toBe(190000);
    expect(r.arrCents).toBe(r.mrrCents * 12);
    for (const v of [...Object.values(r.variableCents), ...Object.values(r.fixedCents), r.totalExpensesCents]) expect(Number.isInteger(v)).toBe(true);
    expect(r.totalExpensesCents).toBe(r.totalVariableCents + r.totalFixedCents);
  });
  it("finds no break-even when each customer loses money", () => {
    expect(simulate({ ...DEFAULT_ASSUMPTIONS, priceMonthly: 1, aiCostPerRequest: 0.05 }).breakEvenCustomers).toBeNull();
  });
  it("scales scenarios with the same free ratio", () => {
    const s = scenarios(DEFAULT_ASSUMPTIONS);
    expect(s.map((x) => x.customers)).toEqual([100, 1000, 10000, 100000]);
    expect(s[1].result.mrrCents).toBe(s[0].result.mrrCents * 10);
  });
  it("handles zero customers", () => {
    const r = simulate({ ...DEFAULT_ASSUMPTIONS, payingCustomers: 0, freeCustomers: 0 });
    expect(r.contributionMarginPct).toBeNull();
    expect(r.costPerPayingCustomerCents).toBeNull();
  });
});

describe("change report", () => {
  it("renders every change", () => {
    const md = renderChangeReportMarkdown({ application: "Demo", base: snapshot, target: snapshot, changes, generatedAt: T });
    for (const c of changes) expect(md).toContain(c.title.replace(/\|/g, "\\|").slice(0, 20));
  });
});
