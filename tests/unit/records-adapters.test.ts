import { describe, expect, it } from "vitest";
import { federalRegister, fdaFood, gleif, nvd, openalex, providerForIdentifier, ror } from "@/modules/sources/adapters/records";
import type { AdapterContext } from "@/modules/sources/types";

const ctx = (terms: string[]): AdapterContext => ({ now: new Date("2026-12-21T12:00:00Z"), credentials: {}, query: { terms } });

describe("public records connectors", () => {
  it("routes exact identifiers to the issuing registry", () => {
    expect(providerForIdentifier("CVE-2024-3094")?.sourceId).toBe("nvd-cve");
    expect(providerForIdentifier("969500WVQ16LAMI5J506")?.sourceId).toBe("gleif-lei");
    expect(providerForIdentifier("https://ror.org/03vek6s52")?.sourceId).toBe("ror-orgs");
    expect(providerForIdentifier("10.1088/0034-4885/67/8/r03")?.sourceId).toBe("openalex");
    expect(providerForIdentifier("F-1671-2024")?.sourceId).toBe("fda-food-enforcement");
    expect(providerForIdentifier("2026-09974")?.sourceId).toBe("federal-register");
    expect(providerForIdentifier("John Smith")).toBeNull();
  });

  it("builds bounded requests on allowed hosts and never puts raw text in paths", () => {
    for (const a of [gleif, ror, federalRegister, fdaFood, openalex, nvd]) {
      const r = a.request(ctx(["harbor <script> flood"]));
      const u = new URL(r.url);
      expect(a.manifest.hosts).toContain(u.hostname);
      expect(r.url).not.toContain("<script>");
    }
    expect(nvd.request(ctx(["CVE-2024-3094"])).url).toContain("cveId=CVE-2024-3094");
    expect(gleif.request(ctx(["969500WVQ16LAMI5J506"])).url).toContain("filter[lei]=969500WVQ16LAMI5J506");
  });

  it("normalizes GLEIF records with identifiers and unknown fields kept as null", () => {
    const body = JSON.stringify({ data: [{ id: "969500WVQ16LAMI5J506", attributes: { lei: "969500WVQ16LAMI5J506", entity: { legalName: { name: "APPLE TREE" }, legalAddress: { city: "SAINT-LEGER-EN-YVELINES", country: "FR" }, status: "ACTIVE", jurisdiction: "FR" }, registration: { initialRegistrationDate: "2026-11-13T21:01:16Z", lastUpdateDate: "2026-11-13T23:06:28Z", status: "ISSUED" } } }] });
    const n = gleif.normalize(body, ctx(["apple"]));
    expect(n.quarantined).toEqual([]);
    expect(n.candidates[0]!.externalId).toBe("969500WVQ16LAMI5J506");
    expect((n.candidates[0]!.rawMeta.fields as Record<string, unknown>)["Next renewal"]).toBeNull();
  });

  it("treats openFDA 'no matches' as an empty result, and normalizes recalls", () => {
    expect(fdaFood.request(ctx(["salmonella"])).fetch.okStatuses).toContain(404);
    expect(fdaFood.normalize(JSON.stringify({ error: { code: "NOT_FOUND" } }), ctx(["x"])).candidates).toEqual([]);
    const n = fdaFood.normalize(JSON.stringify({ results: [{ recall_number: "F-1671-2024", classification: "Class I", recalling_firm: "Palmer & Company", product_description: "Caramel corn", reason_for_recall: "Potential salmonella contamination", status: "Terminated", city: "Sioux City", state: "IA", country: "United States", report_date: "20240814", recall_initiation_date: "20240503", termination_date: "20251121" }] }), ctx(["salmonella"]));
    expect(n.quarantined).toEqual([]);
    expect(n.candidates[0]!.occurredStart).toBe("2024-05-03T00:00:00.000Z");
  });

  it("normalizes Federal Register, ROR, OpenAlex and NVD shapes", () => {
    expect(federalRegister.normalize(JSON.stringify({ results: [{ title: "Call for Nominations", type: "Notice", abstract: "x", document_number: "2026-09974", html_url: "https://www.federalregister.gov/d/2026-09974", publication_date: "2026-05-19", agencies: [{ name: "Geological Survey" }] }] }), ctx(["q"])).candidates).toHaveLength(1);
    const r = ror.normalize(JSON.stringify({ items: [{ id: "https://ror.org/044hpwe09", names: [{ value: "IIT@Harvard", types: ["ror_display"] }], locations: [{ geonames_details: { lat: 42.3751, lng: -71.10561, name: "Cambridge", country_name: "United States" } }], types: ["facility"], status: "active", links: [{ type: "website", value: "https://www.iit.it" }], admin: { last_modified: { date: "2024-12-11" } } }] }), ctx(["q"]));
    expect(r.quarantined).toEqual([]);
    expect(r.candidates[0]!.geometry?.type).toBe("Point");
    const o = openalex.normalize(JSON.stringify({ results: [{ id: "https://openalex.org/W2120007352", doi: "https://doi.org/10.1088/0034-4885/67/8/r03", display_name: "The physics of earthquakes", publication_date: "2004-07-13", updated_date: "2026-12-19T07:32:56.254426", abstract_inverted_index: { The: [0], physics: [1] } }] }), ctx(["q"]));
    expect(o.quarantined).toEqual([]);
    expect(o.candidates[0]!.excerpt).toBe("The physics");
    const v = nvd.normalize(JSON.stringify({ vulnerabilities: [{ cve: { id: "CVE-1999-0428", published: "1999-03-22T05:00:00.000", lastModified: "2026-06-16T21:48:22.500", vulnStatus: "Modified", descriptions: [{ lang: "en", value: "OpenSSL session reuse." }], metrics: { cvssMetricV2: [{ source: "nvd@nist.gov", cvssData: { version: "2.0", baseScore: 7.5 }, baseSeverity: "HIGH" }] } } }] }), ctx(["q"]));
    expect(v.quarantined).toEqual([]);
    expect(v.candidates[0]!.severity).toBe("high");
  });
});
