/* eslint-disable @typescript-eslint/no-explicit-any -- raw third-party JSON is untyped here; every candidate is validated by the zod Candidate schema in collect() before use. */
import type { AdapterContext, SourceAdapter, SourceManifest, SourceRights } from "../types";
import { clip, collect, parseJson, safeUrl, toIso } from "./util";
import { cleanTerms } from "./discovery";
import { ID_PATTERNS } from "../identifiers";

/**
 * Domain registration metadata (RDAP) and federal award data (USAspending). Both are organization- or
 * asset-level public records. RDAP output keeps only registry facts (dates, status, registrar, nameservers):
 * contact entities other than the registrar are dropped and never reconstructed.
 */

function ua(ctx: AdapterContext) {
  const contact = ctx.contact?.trim();
  return contact ? `NEXAVRYN-personal-research/0.4 (${contact})` : "NEXAVRYN-personal-research/0.4";
}

type M = Omit<SourceManifest, "modes" | "runnable" | "credentialNames" | "reviewState" | "reviewedAt" | "access" | "tier"> & Partial<SourceManifest>;
function manifest(m: M): SourceManifest {
  return { modes: ["public-research"], runnable: true, credentialNames: [], reviewState: "reviewed", reviewedAt: "2026-12-22", access: "open", tier: "P1", integration: "official-rest", costPerSearch: "Free", ...m };
}

const PUBLIC: (a: string, b: string) => SourceRights = (attribution, basis) => ({ cache: true, excerpt: true, export: true, modelProcessing: true, embedding: true, translation: true, attribution, basis });

/**
 * Authoritative RDAP base URLs, copied from the IANA RDAP DNS bootstrap file (https://data.iana.org/rdap/dns.json,
 * publication 2026-12-02T20:00:03Z). TLDs that IANA does not list have no registered RDAP service; we say so
 * instead of guessing a server.
 */
export const RDAP_BOOTSTRAP: Record<string, string> = {
  com: "https://rdap.verisign.com/com/v1/",
  net: "https://rdap.verisign.com/net/v1/",
  cc: "https://tld-rdap.verisign.com/cc/v1/",
  org: "https://rdap.publicinterestregistry.org/rdap/",
  info: "https://rdap.identitydigital.services/rdap/",
  ai: "https://rdap.identitydigital.services/rdap/",
  app: "https://pubapi.registry.google/rdap/",
  dev: "https://pubapi.registry.google/rdap/",
  gov: "https://rdap.nic.gov/rdap/",
  xyz: "https://rdap.centralnic.com/xyz/",
  biz: "https://rdap.nic.biz/",
  tv: "https://rdap.nic.tv/",
};
export const RDAP_BOOTSTRAP_PUBLICATION = "2026-12-02T20:00:03Z";
const RDAP_HOSTS = [...new Set(Object.values(RDAP_BOOTSTRAP).map((u) => new URL(u).hostname))];

export function rdapBaseFor(domain: string): string | null {
  const tld = domain.toLowerCase().split(".").pop() ?? "";
  return RDAP_BOOTSTRAP[tld] ?? null;
}

function exactDomain(ctx: AdapterContext): string | null {
  const t = (ctx.query?.terms ?? [])[0]?.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return t && (ctx.query?.terms ?? []).length === 1 && ID_PATTERNS.domain.test(t) ? t : null;
}

function vcardName(ent: any): string | null {
  const arr = ent?.vcardArray?.[1];
  if (!Array.isArray(arr)) return null;
  const fn = arr.find((x: any) => Array.isArray(x) && x[0] === "fn");
  return fn && typeof fn[3] === "string" ? fn[3] : null;
}

export const rdap: SourceAdapter = {
  manifest: manifest({
    id: "rdap-domain",
    name: "Domain registration data (RDAP via IANA bootstrap)",
    family: "IANA/RDAP",
    category: "registry",
    description: "Registry RDAP for a domain name: registration, expiration and last-changed dates, status codes, registrar and nameservers. Contact data for registrants is never kept.",
    docsUrl: "https://www.icann.org/en/contracted-parties/registry-operators/resources/registration-data-access-protocol",
    termsUrl: "https://lookup.icann.org/",
    hosts: RDAP_HOSTS,
    approvedUse: "Domain age, status and registrar for public domains. Domain age is a clue, not proof of fraud.",
    probeResult: "Registry hosts are not reachable from the build container; run verified from the deployed host. Bootstrap copied from IANA dns.json (2026-12-02).",
    cadenceSec: 0,
    staleAfterSec: 7 * 86400,
    rateLimit: "Registry-specific; one request per lookup.",
    rights: PUBLIC("Registration data: the TLD registry via RDAP", "Public RDAP responses; registrant contact fields are dropped before storage."),
    capabilities: { keywordSearch: "none", dateFilter: "none", geographic: "none", history: "Current registry state", language: "en" },
    cannot: `Exact domain names only, for TLDs listed in the IANA bootstrap snapshot (${Object.keys(RDAP_BOOTSTRAP).map((t) => "." + t).join(" ")}). No registrant identity, no WHOIS history, no reputation.`,
  }),
  request: (ctx) => {
    const d = exactDomain(ctx) ?? "example.com";
    const base = rdapBaseFor(d);
    if (!base) throw new Error(`.${d.split(".").pop()} has no RDAP service in the IANA bootstrap snapshot (${RDAP_BOOTSTRAP_PUBLICATION})`);
    return { url: `${base}domain/${encodeURIComponent(d)}`, fetch: { userAgent: ua(ctx), accept: "application/rdap+json, application/json", maxBytes: 1_000_000, timeoutMs: 10000, okStatuses: [404] } };
  },
  normalize(body) {
    const d = parseJson(body) as any;
    const rows = d && d.objectClassName === "domain" ? [d] : [];
    return collect(rows, (r) => {
      const name = String(r.ldhName ?? r.unicodeName ?? "").toLowerCase();
      const ev = (action: string) => (Array.isArray(r.events) ? r.events.find((e: any) => e.eventAction === action)?.eventDate : null) ?? null;
      const reg = ev("registration");
      const exp = ev("expiration");
      const changed = ev("last changed");
      const registrarEnt = (Array.isArray(r.entities) ? r.entities : []).find((e: any) => Array.isArray(e.roles) && e.roles.includes("registrar"));
      const registrar = vcardName(registrarEnt);
      const ianaId = (registrarEnt?.publicIds ?? []).find((p: any) => /IANA/i.test(p.type ?? ""))?.identifier ?? null;
      const status: string[] = Array.isArray(r.status) ? r.status.map(String) : [];
      const ns: string[] = (Array.isArray(r.nameservers) ? r.nameservers : []).map((n: any) => String(n.ldhName ?? "").toLowerCase()).filter(Boolean).slice(0, 6);
      const ageDays = reg ? Math.floor((Date.now() - new Date(reg).getTime()) / 864e5) : null;
      return {
        externalId: name,
        canonicalUrl: safeUrl(`https://lookup.icann.org/en/lookup?name=${encodeURIComponent(name)}`),
        publisher: "Registry RDAP",
        sourceType: "official",
        category: "domain registration",
        title: `${name} · registered ${reg ? reg.slice(0, 10) : "date not provided"}`.slice(0, 480),
        excerpt: clip(
          [ageDays !== null ? `Domain age: ${ageDays} days` : "Registration date not provided", exp ? `Expires ${exp.slice(0, 10)}` : null, status.length ? `Status: ${status.join(", ")}` : null, registrar ? `Registrar: ${registrar}` : null]
            .filter(Boolean)
            .join(" · "),
          600,
        ),
        language: "en",
        publishedAt: toIso(reg),
        sourceUpdatedAt: toIso(changed),
        occurredStart: null,
        occurredEnd: null,
        occurredPrecision: "unknown",
        locationType: "unlocated",
        locationLabel: null,
        geometry: null,
        evidenceState: "reported",
        rawMeta: {
          recordKind: "domain",
          identifiers: { Domain: name, "Registry handle": r.handle ?? null },
          fields: {
            "Registration date": reg,
            "Expiration date": exp,
            "Last changed": changed,
            "Domain age (days)": ageDays,
            Status: status.join(", ") || null,
            Registrar: registrar,
            "Registrar IANA ID": ianaId,
            Nameservers: ns.join(", ") || null,
            "Registrant contact": "Not retained (privacy)",
          },
        },
      };
    });
  },
};

const AWARD_TYPES = ["A", "B", "C", "D"]; // contracts (documented code group)

export const usaspending: SourceAdapter = {
  manifest: manifest({
    id: "usaspending-awards",
    name: "USAspending federal contract awards",
    family: "USAspending",
    category: "government",
    integration: "government-open-data",
    description: "Federal contract awards by keyword: award ID, recipient organization, amount, awarding agency, period of performance and description.",
    docsUrl: "https://api.usaspending.gov/docs/endpoints",
    termsUrl: "https://www.usaspending.gov/about",
    hosts: ["api.usaspending.gov"],
    approvedUse: "Organization-level federal spending research.",
    probeResult: "Host not reachable from the build container; request body follows the published api_contracts spending_by_award.md; run verified from the deployed host.",
    cadenceSec: 0,
    staleAfterSec: 7 * 86400,
    rateLimit: "No key; no published hard limit. One request per search.",
    rights: PUBLIC("USAspending.gov, U.S. Department of the Treasury", "Federal spending data is a U.S. Government work published for public use."),
    capabilities: { keywordSearch: "native", dateFilter: "native", geographic: "none", history: "Awards from FY2008 onward; this search covers the last 2 years", language: "en" },
    cannot: "Contracts only in this build (no grants, loans or sub-awards). Individual recipients are not searched; results are organization-level.",
  }),
  request: (ctx) => {
    const terms = cleanTerms(ctx, 3).filter((t) => t.length >= 3);
    const end = ctx.now.toISOString().slice(0, 10);
    const start = new Date(ctx.now.getTime() - 730 * 864e5).toISOString().slice(0, 10);
    const body = {
      subawards: false,
      limit: 15,
      page: 1,
      sort: "Award Amount",
      order: "desc",
      filters: { award_type_codes: AWARD_TYPES, keywords: terms.length ? terms : ["cybersecurity"], time_period: [{ start_date: start, end_date: end }] },
      fields: ["Award ID", "Recipient Name", "Start Date", "End Date", "Award Amount", "Awarding Agency", "Awarding Sub Agency", "Description", "generated_internal_id"],
    };
    return { url: "https://api.usaspending.gov/api/v2/search/spending_by_award/", fetch: { userAgent: ua(ctx), maxBytes: 2_000_000, timeoutMs: 15000, jsonBody: JSON.stringify(body) } };
  },
  normalize(body) {
    const d = parseJson(body) as { results?: any[] };
    return collect(Array.isArray(d.results) ? d.results : [], (r) => {
      const gid = String(r.generated_internal_id ?? r["Award ID"] ?? "");
      const amt = typeof r["Award Amount"] === "number" ? r["Award Amount"] : Number(r["Award Amount"] ?? NaN);
      const money = Number.isFinite(amt) ? `$${Math.round(amt).toLocaleString("en-US")}` : "amount not provided";
      const agency = [r["Awarding Agency"], r["Awarding Sub Agency"]].filter(Boolean).join(" / ");
      return {
        externalId: gid,
        canonicalUrl: safeUrl(`https://www.usaspending.gov/award/${encodeURIComponent(gid)}`),
        publisher: "USAspending.gov",
        sourceType: "official",
        category: "federal award",
        title: `${r["Recipient Name"] ?? "Recipient not provided"} · ${money} · ${r["Award ID"] ?? gid}`.slice(0, 480),
        excerpt: clip([agency ? `Awarding: ${agency}` : null, r.Description ? String(r.Description) : null].filter(Boolean).join(" · "), 700),
        language: "en",
        publishedAt: toIso(r["Start Date"]),
        sourceUpdatedAt: null,
        occurredStart: toIso(r["Start Date"]),
        occurredEnd: toIso(r["End Date"]),
        occurredPrecision: "date",
        locationType: "unlocated",
        locationLabel: null,
        geometry: null,
        evidenceState: "reported",
        rawMeta: {
          recordKind: "award",
          identifiers: { "Award ID": r["Award ID"] ?? null, "USAspending ID": gid },
          fields: { Recipient: r["Recipient Name"] ?? null, Amount: Number.isFinite(amt) ? amt : null, "Awarding agency": r["Awarding Agency"] ?? null, "Sub-agency": r["Awarding Sub Agency"] ?? null, Start: r["Start Date"] ?? null, End: r["End Date"] ?? null },
        },
      };
    });
  },
};

export const RDAP_SPENDING_ADAPTERS: SourceAdapter[] = [rdap, usaspending];
