import { describe, expect, it } from "vitest";
import { fromFileMap } from "@/engine/archive";
import { runBlueprint } from "@/engine/blueprint";
import { compareBlueprints, DELTA_RULES, summariseChanges } from "@/engine/delta";
import { evaluateRisks } from "@/engine/risk";

const T = new Date("2026-01-01T00:00:00Z");
const pkg = (deps: Record<string, string>) => JSON.stringify({ name: "t", dependencies: deps });
const bp = (files: Record<string, string>) => runBlueprint(fromFileMap(files), T);

describe("NX Delta", () => {
  const a = bp({ "package.json": pkg({ next: "15.0.0", stripe: "^17.0.0", "@clerk/nextjs": "^5.0.0" }), "db/001.sql": "create table users (id uuid primary key, email text);\ncreate table logs (id int);", "README.md": "# app" });
  const b = bp({ "package.json": pkg({ next: "15.1.0", stripe: "^18.0.0", "next-auth": "^5.0.0", resend: "^4.0.0" }), "db/001.sql": "create table users (id uuid primary key, email text, name text);", "README.md": "# app", "src/x.ts": "process.env.RESEND_API_KEY" });
  const changes = compareBlueprints(a, b);
  const by = (rule: string) => changes.filter((c) => c.ruleId === rule);

  it("is deterministic", () => {
    expect(compareBlueprints(a, b)).toEqual(changes);
  });
  it("classifies dependency version changes", () => {
    expect(by("dep.major")[0]?.title).toMatch(/stripe/);
    expect(by("dep.minor")[0]?.title).toMatch(/next/);
    expect(by("dep.major")[0]?.severity).toBe(DELTA_RULES["dep.major"].severity);
  });
  it("flags auth provider changes as high", () => {
    // Clerk removed and Auth.js added: two high-severity auth changes.
    expect(by("auth.changed")).toHaveLength(2);
    expect(by("auth.changed").every((c) => c.severity === "high")).toBe(true);
  });
  it("detects table removal and column change", () => {
    expect(by("db.table_removed")[0]?.title).toMatch(/logs/);
    expect(by("db.table_changed")[0]?.title).toMatch(/users/);
  });
  it("detects new env vars and services", () => {
    expect(by("env.added").map((c) => c.title).join()).toMatch(/RESEND_API_KEY/);
    expect(changes.some((c) => c.category === "external_service" && /Resend/.test(c.title))).toBe(true);
  });
  it("reports no changes for identical snapshots", () => {
    expect(compareBlueprints(a, a)).toEqual([]);
    expect(summariseChanges([]).total).toBe(0);
  });
});

describe("NX Risk", () => {
  const b = bp({ "package.json": pkg({ next: "15.0.0" }), "src/a.ts": "process.env.SECRET_THING; process.env.NEXT_PUBLIC_API_SECRET" });
  const risks = evaluateRisks({ blueprint: b, application: { ownerName: null, productionUrl: null }, ownership: [] });
  const keys = risks.map((r) => r.ruleId);
  it("flags undocumented env vars, missing docs, owner and lockfile", () => {
    for (const k of ["env.undocumented", "env.public_secret", "docs.no_readme", "owner.missing", "deps.no_lockfile"]) expect(keys, k).toContain(k);
  });
  it("every risk has evidence classification and recommendation", () => {
    for (const r of risks) {
      expect(r.recommendation.length).toBeGreaterThan(10);
      expect(["confirmed_finding", "potential_risk", "missing_information", "user_reported", "verified_vulnerability"]).toContain(r.classification);
    }
  });
  it("clears the owner risk when an owner is set", () => {
    const r2 = evaluateRisks({ blueprint: b, application: { ownerName: "Connor", productionUrl: null }, ownership: [] });
    expect(r2.map((r) => r.ruleId)).not.toContain("owner.missing");
  });
});
