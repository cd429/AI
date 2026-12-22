import { describe, expect, it } from "vitest";
import { rdap, rdapBaseFor, usaspending } from "@/modules/sources/adapters/rdap-spending";
import { providerForIdentifier } from "@/modules/sources/identifiers";
import type { AdapterContext } from "@/modules/sources/types";

const ctx = (terms: string[]): AdapterContext => ({ now: new Date("2026-12-22T12:00:00Z"), credentials: {}, query: { terms } });

describe("domain registration (RDAP)", () => {
  it("routes domain names to RDAP but not DOIs, CVEs or sentences", () => {
    expect(providerForIdentifier("example.com")?.sourceId).toBe("rdap-domain");
    expect(providerForIdentifier("https://Example.org/path")?.sourceId).toBe("rdap-domain");
    expect(providerForIdentifier("10.1088/0034-4885/67/8/r03")?.sourceId).toBe("openalex");
    expect(providerForIdentifier("CVE-2024-3094")?.sourceId).toBe("nvd-cve");
    expect(providerForIdentifier("flooding in miami")).toBeNull();
  });

  it("uses the IANA bootstrap server for the TLD and refuses TLDs it does not list", () => {
    expect(rdap.request(ctx(["example.com"])).url).toBe("https://rdap.verisign.com/com/v1/domain/example.com");
    expect(new URL(rdap.request(ctx(["nexavryn.app"])).url).hostname).toBe("pubapi.registry.google");
    expect(rdapBaseFor("example.io")).toBeNull();
    expect(() => rdap.request(ctx(["example.io"]))).toThrow(/no RDAP service/);
    for (const d of ["example.com", "example.org", "example.gov"]) expect(rdap.manifest.hosts).toContain(new URL(rdap.request(ctx([d])).url).hostname);
  });

  it("keeps dates, status, registrar and nameservers but drops registrant contacts", () => {
    const body = JSON.stringify({
      objectClassName: "domain",
      ldhName: "EXAMPLE.COM",
      handle: "2336799_DOMAIN_COM-VRSN",
      status: ["client delete prohibited", "client transfer prohibited"],
      events: [
        { eventAction: "registration", eventDate: "1995-08-14T04:00:00Z" },
        { eventAction: "expiration", eventDate: "2027-08-13T04:00:00Z" },
        { eventAction: "last changed", eventDate: "2026-08-14T07:01:39Z" },
      ],
      entities: [
        { objectClassName: "entity", roles: ["registrar"], publicIds: [{ type: "IANA Registrar ID", identifier: "376" }], vcardArray: ["vcard", [["version", {}, "text", "4.0"], ["fn", {}, "text", "RESERVED-Internet Assigned Numbers Authority"]]] },
        { objectClassName: "entity", roles: ["registrant"], vcardArray: ["vcard", [["fn", {}, "text", "Jane Private Person"], ["email", {}, "text", "jane@example.net"]]] },
      ],
      nameservers: [{ ldhName: "A.IANA-SERVERS.NET" }, { ldhName: "B.IANA-SERVERS.NET" }],
    });
    const n = rdap.normalize(body, ctx(["example.com"]));
    expect(n.quarantined).toEqual([]);
    const c = n.candidates[0]!;
    expect(c.externalId).toBe("example.com");
    const f = c.rawMeta.fields as Record<string, unknown>;
    expect(f["Registration date"]).toBe("1995-08-14T04:00:00Z");
    expect(f.Registrar).toBe("RESERVED-Internet Assigned Numbers Authority");
    expect(f.Nameservers).toBe("a.iana-servers.net, b.iana-servers.net");
    expect(JSON.stringify(c)).not.toContain("Jane");
    expect(JSON.stringify(c)).not.toContain("jane@");
  });

  it("treats an RDAP 404 as no match, not an error", () => {
    expect(rdap.request(ctx(["example.com"])).fetch.okStatuses).toContain(404);
    expect(rdap.normalize(JSON.stringify({ errorCode: 404, title: "Not Found" }), ctx(["nope.com"])).candidates).toEqual([]);
  });
});

describe("USAspending contract awards", () => {
  it("sends a bounded POST search with keywords and a two-year window", () => {
    const r = usaspending.request(ctx(["port <b> security"]));
    expect(r.url).toBe("https://api.usaspending.gov/api/v2/search/spending_by_award/");
    const b = JSON.parse(r.fetch.jsonBody!);
    expect(b.filters.keywords).toEqual(["port b security"]);
    expect(b.filters.award_type_codes).toEqual(["A", "B", "C", "D"]);
    expect(b.filters.time_period[0]).toEqual({ start_date: "2024-12-22", end_date: "2026-12-22" });
    expect(b.limit).toBe(15);
  });

  it("normalizes awards with a link to the award page", () => {
    const n = usaspending.normalize(JSON.stringify({ results: [{ "Award ID": "70Z02324C93230001", "Recipient Name": "ACME PORT SERVICES LLC", "Start Date": "2024-03-01", "End Date": "2026-02-28", "Award Amount": 1234567.8, "Awarding Agency": "Department of Homeland Security", "Awarding Sub Agency": "U.S. Coast Guard", Description: "Harbor patrol vessel maintenance", generated_internal_id: "CONT_AWD_70Z02324C93230001_7008_-NONE-_-NONE-" }] }), ctx(["harbor"]));
    expect(n.quarantined).toEqual([]);
    const c = n.candidates[0]!;
    expect(c.canonicalUrl).toBe("https://www.usaspending.gov/award/CONT_AWD_70Z02324C93230001_7008_-NONE-_-NONE-");
    expect(c.title).toContain("$1,234,568");
    expect(c.occurredEnd).toBe("2026-02-28T00:00:00.000Z");
  });
});
