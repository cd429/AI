import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractArchive } from "@/engine/archive";
import { runBlueprint } from "@/engine/blueprint";
import { compareBlueprints } from "@/engine/delta";
import { evaluateRisks } from "@/engine/risk";
import { buildGraph } from "@/engine/graph";

const load = (n: string) => runBlueprint(extractArchive(new Uint8Array(readFileSync(`public/demo/shiftzulu-snapshot-${n}.zip`))), new Date("2026-01-01T00:00:00Z"));

describe("synthetic SHIFTZULU demo through the real engine", () => {
  const a = load("a");
  const b = load("b");

  it("detects the stack of snapshot A", () => {
    const keys = a.technologies.map((t) => t.technology);
    for (const k of ["nextjs", "react", "supabase", "supabase_auth", "stripe", "resend", "vercel", "github_actions", "vitest", "lang_typescript", "nodejs"]) {
      expect(keys, k).toContain(k);
    }
    expect(a.archive.rootName).toBe("shiftzulu-demo");
    expect(a.database.tables.map((t) => t.name).sort()).toEqual(["organizations", "profiles", "shift_assignments", "shifts", "sites"]);
    expect(a.routes.filter((r) => r.kind === "api").map((r) => r.path).sort()).toEqual(["/api/notify", "/api/shifts", "/api/stripe/webhook"]);
    expect(a.routes.find((r) => r.path === "/api/shifts")?.methods).toEqual(["GET", "POST"]);
    expect(a.envVars.map((e) => e.name)).toContain("STRIPE_WEBHOOK_SECRET");
    expect(a.dependencies.find((d) => d.name === "stripe")?.installedVersion).toBe("17.2.1");
    expect(a.excludedSensitiveFiles).toEqual([]);
    expect(a.summary).toMatch(/Next\.js/);
  });

  it("finds the controlled changes in snapshot B", () => {
    const changes = compareBlueprints(a, b);
    const titles = changes.map((c) => c.title);
    expect(titles).toContain("Service detected: Anthropic API");
    expect(titles).toContain("Dependency added: date-fns");
    expect(titles).toContain("Table added: incidents");
    expect(titles.some((t) => t.startsWith("Table changed: shifts (+notes)"))).toBe(true);
    expect(titles).toContain("Environment variable added: ANTHROPIC_API_KEY");
    expect(titles).toContain("API route added: /api/incidents");
    expect(titles).toContain("Deployment configuration changed: vercel.json");
    expect(titles).toContain("Potentially sensitive file present: .env.local");
    expect(changes.find((c) => c.title.startsWith("Dependency updated: stripe"))?.severity).toBe("moderate");
    expect(changes.find((c) => c.title.startsWith("Dependency updated: next"))?.severity).toBe("low");
    expect(changes[0].severity).toBe("critical");
  });

  it("raises evidence-based risks", () => {
    const risks = evaluateRisks({ blueprint: b, previous: a, application: { ownerName: null, productionUrl: null }, ownership: [] });
    const keys = risks.map((r) => r.key);
    expect(keys).toContain("env.undocumented");
    expect(keys).toContain("import.sensitive_files");
    expect(keys).toContain("docs.no_backup");
    expect(keys).toContain("docs.outdated");
    expect(keys).toContain("owner.missing");
    const undocumented = risks.find((r) => r.key === "env.undocumented")!;
    expect(undocumented.description).toContain("INCIDENT_RETENTION_DAYS");
  });

  it("never reads the excluded .env.local", () => {
    expect(b.excludedSensitiveFiles).toEqual([".env.local"]);
    expect(JSON.stringify(b)).not.toContain("this-is-synthetic-and-not-a-secret");
  });

  it("builds an evidence-backed architecture graph", () => {
    const g = buildGraph(b);
    const ids = g.nodes.map((n) => n.id);
    expect(ids).toEqual(expect.arrayContaining(["app:frontend", "app:backend", "tech:supabase", "tech:stripe", "tech:anthropic", "tech:vercel"]));
    const webhook = g.edges.find((e) => e.source === "tech:stripe" && e.target === "app:backend");
    expect(webhook?.label).toBe("webhook");
    expect(webhook?.evidence[0].path).toBe("src/app/api/stripe/webhook/route.ts");
    expect(g.edges.find((e) => e.source === "tech:vercel" && e.target === "app:backend")?.label).toBe("scheduled invocation");
  });
});
