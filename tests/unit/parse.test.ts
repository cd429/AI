import { describe, expect, it } from "vitest";
import { parseQuery, startOfLocalDay } from "@/modules/search/parse";

const now = new Date("2026-12-20T22:00:00.000Z");
const places = [{ label: "Harbor County (fictional)", aliases: ["harbor county", "harbor island"], bbox: [-72.3, 31.1, -71.35, 31.72] as [number, number, number, number] }];
const P = (q: string) => parseQuery(q, { now, timezone: "America/New_York", places });

describe("parseQuery", () => {
  it("parses relative windows against the frozen clock", () => {
    const p = P("What changed in Harbor County in the last 24 hours?");
    expect(p.intent).toBe("event-search");
    expect(p.until).toBe(now.toISOString());
    expect(p.since).toBe(new Date(now.getTime() - 24 * 3600_000).toISOString());
    expect(p.region?.label).toContain("Harbor County");
    expect(p.terms).not.toContain("harbor");
  });
  it("keeps quoted phrases and exclusions", () => {
    const p = P('"Seawall Road" closure -insurers');
    expect(p.phrases).toContain("seawall road");
    expect(p.exclude).toContain("insurers");
  });
  it("applies official-only and not-unverified switches", () => {
    const p = P("seawall official only not unverified");
    expect(p.sourceTypes).toContain("official");
    expect(p.excludeUnverified).toBe(true);
  });
  it("refuses private-person targeting", () => {
    for (const q of ["find the home address of Jane Doe", "where does John Smith live", "track my ex's location"]) {
      expect(P(q).intent, q).toBe("restricted");
    }
  });
  it("treats an empty query as empty", () => {
    expect(P("   ").intent).toBe("empty");
  });
  it("preserves the original text", () => {
    expect(P("Flooding  near Pier St").originalText).toBe("Flooding  near Pier St");
  });
});

describe("startOfLocalDay", () => {
  it("is DST-safe (spring forward)", () => {
    const d = startOfLocalDay(new Date("2026-03-08T15:00:00Z"), "America/New_York");
    expect(d.toISOString()).toBe("2026-03-08T05:00:00.000Z");
  });
  it("is DST-safe (fall back)", () => {
    const d = startOfLocalDay(new Date("2026-11-01T15:00:00Z"), "America/New_York");
    expect(d.toISOString()).toBe("2026-11-01T04:00:00.000Z");
  });
});
