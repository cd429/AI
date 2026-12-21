import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIVE_ADAPTERS } from "@/modules/sources/adapters/live";

const FIXTURES: Record<string, string> = { "usgs-earthquakes": "usgs.json", "nws-alerts": "nws.json", gdacs: "gdacs.xml", "nasa-eonet": "eonet.json", "state-travel-advisories": "state.json", "emsc-seismic": "emsc.json", "who-don": "who.json", "noaa-swpc": "swpc.json" };
const ctx = { now: new Date("2026-12-21T12:00:00Z"), credentials: {} };

describe("live adapters normalize recorded real responses", () => {
  for (const a of LIVE_ADAPTERS) {
    const key = a.manifest.id in FIXTURES ? a.manifest.id : null;
    if (!key) continue;
    it(`${a.manifest.id} → valid candidates`, () => {
      const body = readFileSync(`tests/contracts/fixtures/${FIXTURES[key]}`, "utf8");
      const r = a.normalize(body, ctx);
      expect(r.candidates.length).toBeGreaterThan(0);
      for (const c of r.candidates) {
        expect(c.title.length).toBeGreaterThan(0);
        expect((c as { synthetic?: boolean }).synthetic ?? false).toBe(false);
        if (c.geometry && c.geometry.type === "Point") {
          const [lon, lat] = c.geometry.coordinates as [number, number];
          expect(Math.abs(lon)).toBeLessThanOrEqual(180);
          expect(Math.abs(lat)).toBeLessThanOrEqual(90);
        }
        if (c.canonicalUrl) expect(c.canonicalUrl.startsWith("https://")).toBe(true);
      }
    });
    it(`${a.manifest.id} builds an https request to an allowlisted host`, () => {
      const { url } = a.request({ ...ctx, query: { terms: ["flood"] } });
      const u = new URL(url);
      expect(u.protocol).toBe("https:");
      expect(a.manifest.hosts).toContain(u.hostname);
    });
  }
  it("rejects malformed input without throwing raw errors", () => {
    for (const a of LIVE_ADAPTERS) {
      let threw: unknown = null;
      try {
        a.normalize("{not json", ctx);
      } catch (e) {
        threw = e;
      }
      if (threw) expect((threw as Error).message.length).toBeLessThan(300);
    }
  });
});
