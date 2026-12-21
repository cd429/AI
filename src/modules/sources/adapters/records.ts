/* eslint-disable @typescript-eslint/no-explicit-any -- raw third-party JSON is untyped here; every candidate is validated by the zod Candidate schema in collect() before use. */
import type { AdapterContext, SourceAdapter, SourceManifest, SourceRights } from "../types";
import { clip, collect, parseJson, safeUrl, stripHtml, toIso } from "./util";
import { cleanTerms } from "./discovery";

/**
 * Public records connectors: documented, free, no-key APIs for organizations, government publications,
 * regulatory actions, research literature and vulnerabilities. They return records about organizations,
 * documents and products — never people-finder data. Each is one bounded request per search, attributed,
 * timestamped and validated through collect().
 */

function ua(ctx: AdapterContext) {
  const contact = ctx.contact?.trim();
  return contact ? `NEXAVRYN-personal-research/0.3 (${contact})` : "NEXAVRYN-personal-research/0.3";
}

const OPEN_DATA = (attribution: string, basis: string): SourceRights => ({
  cache: true,
  excerpt: true,
  export: true,
  modelProcessing: true,
  embedding: true,
  translation: true,
  attribution,
  basis,
});

type M = Omit<SourceManifest, "modes" | "runnable" | "credentialNames" | "reviewState" | "reviewedAt" | "access" | "tier"> & Partial<SourceManifest>;
function manifest(m: M): SourceManifest {
  return { modes: ["public-research"], runnable: true, credentialNames: [], reviewState: "reviewed", reviewedAt: "2026-12-21", access: "open", tier: "P1", ...m };
}

const NOT_PROBED = "Host not allowlisted in build container; response shape checked against the live API on 2026-12-21, run verified from the deployed host.";

export { ID_PATTERNS, providerForIdentifier } from "../identifiers";
import { ID_PATTERNS } from "../identifiers";

/** The raw first term when it is a single exact identifier for this connector. */
function exactId(ctx: AdapterContext, re: RegExp): string | null {
  const t = (ctx.query?.terms ?? [])[0]?.trim();
  return t && (ctx.query?.terms ?? []).length === 1 && re.test(t) ? t : null;
}

// ---------------- GLEIF: Legal Entity Identifier registry (business registry) ----------------
export const gleif: SourceAdapter = {
  manifest: manifest({
    id: "gleif-lei",
    name: "GLEIF Legal Entity Identifier registry",
    family: "GLEIF",
    category: "registry",
    description: "Global registry of legal entities (companies, funds, public bodies) with LEI, legal name, jurisdiction, registered address and registration status.",
    docsUrl: "https://www.gleif.org/en/lei-data/gleif-api",
    termsUrl: "https://www.gleif.org/en/meta/lei-data-terms-of-use",
    hosts: ["api.gleif.org"],
    approvedUse: "Organization identity and registration status for research (no individuals).",
    probeResult: NOT_PROBED,
    cadenceSec: 0,
    staleAfterSec: 7 * 86400,
    rateLimit: "60 requests/min per IP (documented); one request per search.",
    rights: OPEN_DATA("LEI data: GLEIF, CC0 1.0", "GLEIF publishes LEI reference data under CC0 1.0."),
    capabilities: { keywordSearch: "native", dateFilter: "none", geographic: "country", history: "Current registry state + last update date", language: "multilingual" },
    cannot: "Legal entities only. Not a beneficial-ownership or people register. Registration status is not proof of current operation.",
  }),
  request: (ctx) => {
    const id = exactId(ctx, ID_PATTERNS.lei);
    const qstr = cleanTerms(ctx).join(" ") || "registry";
    const filter = id ? `filter[lei]=${encodeURIComponent(id.toUpperCase())}` : `filter[fulltext]=${encodeURIComponent(qstr)}`;
    return { url: `https://api.gleif.org/api/v1/lei-records?${filter}&page[size]=15`, fetch: { userAgent: ua(ctx), accept: "application/vnd.api+json, application/json", maxBytes: 3_000_000, timeoutMs: 10000 } };
  },
  normalize(body) {
    const d = parseJson(body) as { data?: any[] };
    return collect(Array.isArray(d.data) ? d.data : [], (r) => {
      const a = r.attributes ?? {};
      const e = a.entity ?? {};
      const reg = a.registration ?? {};
      const addr = e.legalAddress ?? {};
      const lei = String(a.lei ?? r.id);
      const place = [addr.city, addr.region, addr.country].filter(Boolean).join(", ");
      const name = String(e.legalName?.name ?? lei);
      return {
        externalId: lei,
        canonicalUrl: safeUrl(`https://search.gleif.org/#/record/${encodeURIComponent(lei)}`),
        publisher: "GLEIF",
        sourceType: "official",
        category: "legal entity",
        title: `${name} · LEI ${lei}`.slice(0, 480),
        excerpt: clip(
          [
            `Entity status: ${e.status ?? "unknown"}`,
            `Registration: ${reg.status ?? "unknown"}`,
            e.jurisdiction ? `Jurisdiction: ${e.jurisdiction}` : null,
            e.legalForm?.id ? `Legal form code: ${e.legalForm.id}` : null,
            place ? `Registered address: ${place}` : null,
          ]
            .filter(Boolean)
            .join(" · "),
          600,
        ),
        language: "en",
        publishedAt: toIso(reg.initialRegistrationDate),
        sourceUpdatedAt: toIso(reg.lastUpdateDate),
        occurredStart: null,
        occurredEnd: null,
        occurredPrecision: "unknown",
        locationType: "mentioned",
        locationLabel: place || null,
        geometry: null,
        evidenceState: reg.status === "ISSUED" ? "reported" : "unverified",
        rawMeta: {
          recordKind: "registry",
          identifiers: { LEI: lei },
          fields: {
            "Legal name": name,
            "Entity status": e.status ?? null,
            "Registration status": reg.status ?? null,
            Jurisdiction: e.jurisdiction ?? null,
            "Legal form code": e.legalForm?.id ?? null,
            "Registered city": addr.city ?? null,
            "Registered country": addr.country ?? null,
            "Initial registration": reg.initialRegistrationDate ?? null,
            "Next renewal": reg.nextRenewalDate ?? null,
            "Managing LOU": reg.managingLou ?? null,
          },
        },
      };
    });
  },
};

// ---------------- ROR: Research Organization Registry (institutional directory) ----------------
export const ror: SourceAdapter = {
  manifest: manifest({
    id: "ror-orgs",
    name: "ROR Research Organization Registry",
    family: "ROR",
    category: "directory",
    description: "Directory of universities, agencies, labs, hospitals and other institutions with ROR ID, type, location, website and status.",
    docsUrl: "https://ror.readme.io/v2/docs/rest-api",
    termsUrl: "https://ror.org/about/faqs/#what-license-applies-to-ror-data",
    hosts: ["api.ror.org"],
    approvedUse: "Institutional directory lookups (organizations only).",
    probeResult: NOT_PROBED,
    cadenceSec: 0,
    staleAfterSec: 30 * 86400,
    rateLimit: "2000 requests / 5 min per IP (documented); one request per search.",
    rights: OPEN_DATA("Research Organization Registry, CC0 1.0", "ROR data is released under CC0 1.0."),
    capabilities: { keywordSearch: "native", dateFilter: "none", geographic: "point", history: "Current directory state", language: "multilingual" },
    cannot: "Institutions only; no staff directories or individuals.",
  }),
  request: (ctx) => {
    const id = exactId(ctx, ID_PATTERNS.ror);
    const qstr = id ? `"${id.replace(/^https:\/\/ror\.org\//i, "")}"` : cleanTerms(ctx).join(" ") || "institute";
    return { url: `https://api.ror.org/v2/organizations?query=${encodeURIComponent(qstr)}`, fetch: { userAgent: ua(ctx), maxBytes: 3_000_000, timeoutMs: 10000 } };
  },
  normalize(body) {
    const d = parseJson(body) as { items?: any[] };
    return collect((Array.isArray(d.items) ? d.items : []).slice(0, 15), (o) => {
      const names: any[] = Array.isArray(o.names) ? o.names : [];
      const display = names.find((n) => Array.isArray(n.types) && n.types.includes("ror_display"))?.value ?? names[0]?.value ?? String(o.id);
      const loc = Array.isArray(o.locations) ? o.locations[0]?.geonames_details : null;
      const lon = Number(loc?.lng);
      const lat = Number(loc?.lat);
      const geo = Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90 ? { type: "Point" as const, coordinates: [lon, lat] as [number, number] } : null;
      const website = Array.isArray(o.links) ? o.links.find((l: any) => l.type === "website")?.value : null;
      const place = loc ? [loc.name, loc.country_name].filter(Boolean).join(", ") : "";
      const types = Array.isArray(o.types) ? o.types.join(", ") : "";
      return {
        externalId: String(o.id),
        canonicalUrl: safeUrl(o.id),
        publisher: "Research Organization Registry",
        sourceType: "reference",
        category: "institution",
        title: `${display}${types ? ` · ${types}` : ""}`.slice(0, 480),
        excerpt: clip([place && `Location: ${place}`, `Status: ${o.status ?? "unknown"}`, o.established ? `Established ${o.established}` : null, website ? `Website: ${website}` : null].filter(Boolean).join(" · "), 600),
        language: "en",
        publishedAt: toIso(o.admin?.created?.date),
        sourceUpdatedAt: toIso(o.admin?.last_modified?.date),
        occurredStart: null,
        occurredEnd: null,
        occurredPrecision: "unknown",
        locationType: geo ? "approximate" : place ? "mentioned" : "unlocated",
        locationLabel: place || null,
        locationSupport: geo ? "City-level coordinates from GeoNames via ROR" : null,
        precisionM: geo ? 10000 : null,
        geometry: geo,
        evidenceState: "reported",
        rawMeta: {
          recordKind: "directory",
          identifiers: { ROR: String(o.id), ...(o.external_ids ? Object.fromEntries((o.external_ids as any[]).slice(0, 4).map((x) => [String(x.type).toUpperCase(), x.preferred ?? x.all?.[0] ?? null])) : {}) },
          fields: { Name: display, Types: types || null, Status: o.status ?? null, Established: o.established ?? null, City: loc?.name ?? null, Country: loc?.country_name ?? null, Website: website ?? null },
        },
      };
    });
  },
};

// ---------------- Federal Register (US government publications) ----------------
export const federalRegister: SourceAdapter = {
  manifest: manifest({
    id: "federal-register",
    name: "Federal Register (US government documents)",
    family: "US Office of the Federal Register",
    category: "government",
    description: "Rules, proposed rules, notices and presidential documents published in the US Federal Register since 1994.",
    docsUrl: "https://www.federalregister.gov/developers/documentation/api/v1",
    termsUrl: "https://www.federalregister.gov/reader-aids/policy/legal-status",
    hosts: ["www.federalregister.gov"],
    approvedUse: "Official government publications.",
    probeResult: NOT_PROBED,
    cadenceSec: 0,
    staleAfterSec: 86400,
    rateLimit: "No documented key or quota; one request per search.",
    rights: OPEN_DATA("Federal Register (federalregister.gov), US Government work", "US federal government works are not subject to copyright in the US."),
    capabilities: { keywordSearch: "native", dateFilter: "native", geographic: "none", history: "1994 to present", language: "en" },
    cannot: "The federalregister.gov text is not the official legal edition (the govinfo PDF is). US federal documents only.",
  }),
  request: (ctx) => {
    const id = exactId(ctx, ID_PATTERNS.frDoc);
    const fields = ["title", "type", "abstract", "document_number", "html_url", "publication_date", "agencies", "excerpts"].map((f) => `fields[]=${f}`).join("&");
    const since = ctx.query?.since ? `&conditions[publication_date][gte]=${encodeURIComponent(ctx.query.since.slice(0, 10))}` : "";
    const cond = id ? `conditions[document_numbers][]=${encodeURIComponent(id)}` : `conditions[term]=${encodeURIComponent(cleanTerms(ctx).join(" ") || "emergency")}${since}`;
    return { url: `https://www.federalregister.gov/api/v1/documents.json?${cond}&per_page=20&order=${id ? "relevance" : "newest"}&${fields}`, fetch: { userAgent: ua(ctx), maxBytes: 2_000_000, timeoutMs: 10000 } };
  },
  normalize(body) {
    const d = parseJson(body) as { results?: any[] };
    return collect(Array.isArray(d.results) ? d.results : [], (r) => {
      const agencies = Array.isArray(r.agencies) ? r.agencies.map((a: any) => a.name ?? a.raw_name).filter(Boolean) : [];
      const t = toIso(r.publication_date);
      return {
        externalId: String(r.document_number),
        canonicalUrl: safeUrl(r.html_url),
        publisher: (agencies[0] ?? "Federal Register").slice(0, 200),
        sourceType: "official",
        category: String(r.type ?? "document").toLowerCase().slice(0, 60),
        title: stripHtml(String(r.title ?? "")).slice(0, 480) || "(untitled)",
        excerpt: clip(stripHtml(String(r.abstract ?? r.excerpts ?? "")), 700),
        language: "en",
        publishedAt: t,
        sourceUpdatedAt: t,
        occurredStart: null,
        occurredEnd: null,
        occurredPrecision: "published-only",
        locationType: "mentioned",
        locationLabel: "United States (federal)",
        geometry: null,
        evidenceState: "reported",
        rawMeta: { recordKind: "government publication", identifiers: { "FR doc": String(r.document_number) }, fields: { Type: r.type ?? null, Agencies: agencies.join("; ") || null } },
      };
    });
  },
};

// ---------------- openFDA enforcement reports (recalls) ----------------
function fdaDate(v: unknown): string | null {
  const s = String(v ?? "");
  return /^\d{8}$/.test(s) ? toIso(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00Z`) : null;
}

function fdaAdapter(kind: "food" | "drug" | "device"): SourceAdapter {
  const label = kind === "food" ? "Food" : kind === "drug" ? "Drug" : "Medical device";
  const idRe = new RegExp(`^${kind === "food" ? "F" : kind === "drug" ? "D" : "Z"}-\\d{3,5}-\\d{4}$`, "i");
  return {
    manifest: manifest({
      id: `fda-${kind}-enforcement`,
      name: `openFDA ${label.toLowerCase()} recall enforcement reports`,
      family: "US FDA",
      category: "government",
      description: `${label} recalls classified by FDA: recall number, recalling firm, product, reason, classification and status.`,
      docsUrl: `https://open.fda.gov/apis/${kind}/enforcement/`,
      termsUrl: "https://open.fda.gov/terms/",
      hosts: ["api.fda.gov"],
      approvedUse: "Regulatory recall records about products and firms.",
      probeResult: NOT_PROBED,
      cadenceSec: 0,
      staleAfterSec: 7 * 86400,
      rateLimit: "Without a key: 240 requests/min, 1,000/day per IP (documented); one request per search.",
      rights: OPEN_DATA("openFDA (US Food and Drug Administration)", "openFDA data is public domain / CC0 per open.fda.gov/license."),
      capabilities: { keywordSearch: "native", dateFilter: "local-filter", geographic: "none", history: "2004 to present (weekly updates)", language: "en" },
      cannot: "Enforcement reports only; not adverse-event causation; data is unvalidated per FDA disclaimer.",
    }),
    request: (ctx) => {
      const id = exactId(ctx, idRe);
      const terms = cleanTerms(ctx, 4);
      const search = id ? `recall_number:"${id.toUpperCase()}"` : terms.length ? terms.map((t) => `"${t}"`).join(" AND ") : `classification:"Class I"`;
      return {
        url: `https://api.fda.gov/${kind}/enforcement.json?search=${encodeURIComponent(search)}&sort=report_date:desc&limit=20`,
        fetch: { userAgent: ua(ctx), maxBytes: 3_000_000, timeoutMs: 10000, okStatuses: [404] },
      };
    },
    normalize(body) {
      const d = parseJson(body) as { results?: any[] };
      return collect(Array.isArray(d.results) ? d.results : [], (r) => {
        const place = [r.city, r.state, r.country].filter(Boolean).join(", ");
        const product = stripHtml(String(r.product_description ?? "")).trim();
        return {
          externalId: String(r.recall_number ?? r.event_id),
          canonicalUrl: safeUrl(`https://api.fda.gov/${kind}/enforcement.json?search=recall_number:%22${encodeURIComponent(String(r.recall_number ?? ""))}%22`),
          publisher: "US FDA (openFDA)",
          sourceType: "official",
          category: `${kind} recall`,
          title: `${r.recall_number ?? "Recall"} · ${r.classification ?? "Unclassified"} · ${r.recalling_firm ?? "Unknown firm"}: ${clip(product, 160) ?? "product"}`.slice(0, 480),
          excerpt: clip([`Reason: ${r.reason_for_recall ?? "not stated"}`, `Status: ${r.status ?? "unknown"}`, r.distribution_pattern ? `Distribution: ${r.distribution_pattern}` : null].filter(Boolean).join(" · "), 800),
          language: "en",
          publishedAt: fdaDate(r.report_date),
          sourceUpdatedAt: fdaDate(r.report_date),
          occurredStart: fdaDate(r.recall_initiation_date),
          occurredEnd: fdaDate(r.termination_date),
          occurredPrecision: fdaDate(r.recall_initiation_date) ? "date" : "unknown",
          locationType: "mentioned",
          locationLabel: place ? `Recalling firm: ${place}` : null,
          geometry: null,
          evidenceState: "reported",
          rawMeta: {
            recordKind: "regulatory action",
            identifiers: { "Recall number": r.recall_number ?? null, "Event ID": r.event_id ?? null },
            fields: {
              "Recalling firm": r.recalling_firm ?? null,
              Classification: r.classification ?? null,
              Status: r.status ?? null,
              "Initiated": r.recall_initiation_date ?? null,
              "Terminated": r.termination_date ?? null,
              "Voluntary / mandated": r.voluntary_mandated ?? null,
              "Product quantity": r.product_quantity || null,
              "Firm location": place || null,
            },
          },
        };
      });
    },
  };
}
export const fdaFood = fdaAdapter("food");
export const fdaDrug = fdaAdapter("drug");
export const fdaDevice = fdaAdapter("device");

// ---------------- OpenAlex (academic literature) ----------------
function abstractFrom(inv: unknown): string | null {
  if (!inv || typeof inv !== "object") return null;
  const words: [number, string][] = [];
  for (const [w, pos] of Object.entries(inv as Record<string, number[]>)) if (Array.isArray(pos)) for (const p of pos) words.push([p, w]);
  words.sort((a, b) => a[0] - b[0]);
  return words.length ? words.map((x) => x[1]).join(" ") : null;
}

export const openalex: SourceAdapter = {
  manifest: manifest({
    id: "openalex",
    name: "OpenAlex scholarly works",
    family: "OurResearch",
    category: "academic",
    description: "Index of scholarly papers, reports and datasets with DOI, venue, publication date and abstract.",
    docsUrl: "https://docs.openalex.org/",
    termsUrl: "https://openalex.org/about",
    hosts: ["api.openalex.org"],
    approvedUse: "Academic and reference research.",
    probeResult: NOT_PROBED,
    cadenceSec: 0,
    staleAfterSec: 30 * 86400,
    rateLimit: "100,000 requests/day, 10/s (documented); one request per search.",
    rights: OPEN_DATA("OpenAlex, CC0 1.0", "OpenAlex metadata is released under CC0."),
    capabilities: { keywordSearch: "native", dateFilter: "native", geographic: "none", history: "Scholarly record", language: "multilingual" },
    cannot: "Metadata and abstracts only; full text stays with the publisher. No author profiling.",
  }),
  request: (ctx) => {
    const id = exactId(ctx, ID_PATTERNS.doi);
    const contact = ctx.contact?.includes("@") ? `&mailto=${encodeURIComponent(ctx.contact.trim())}` : "";
    const since = ctx.query?.since ? `,from_publication_date:${encodeURIComponent(ctx.query.since.slice(0, 10))}` : "";
    const q = id
      ? `filter=doi:${encodeURIComponent(id.replace(/^https:\/\/doi\.org\//i, ""))}`
      : `search=${encodeURIComponent(cleanTerms(ctx).join(" ") || "disaster")}${since ? `&filter=${since.slice(1)}` : ""}`;
    return { url: `https://api.openalex.org/works?${q}&per-page=15&select=id,doi,display_name,publication_date,updated_date,type,primary_location,abstract_inverted_index,cited_by_count${contact}`, fetch: { userAgent: ua(ctx), maxBytes: 3_000_000, timeoutMs: 10000 } };
  },
  normalize(body) {
    const d = parseJson(body) as { results?: any[] };
    return collect(Array.isArray(d.results) ? d.results : [], (w) => {
      const venue = w.primary_location?.source?.display_name ?? null;
      return {
        externalId: String(w.doi ?? w.id).replace(/^https:\/\/doi\.org\//i, "doi:"),
        canonicalUrl: safeUrl(w.doi ?? w.id),
        publisher: String(venue ?? "OpenAlex").slice(0, 200),
        sourceType: "reference",
        category: String(w.type ?? "work").slice(0, 60),
        title: stripHtml(String(w.display_name ?? "")).slice(0, 480) || "(untitled)",
        excerpt: clip(abstractFrom(w.abstract_inverted_index), 700),
        language: "en",
        publishedAt: toIso(w.publication_date),
        sourceUpdatedAt: toIso(w.updated_date),
        occurredStart: null,
        occurredEnd: null,
        occurredPrecision: "published-only",
        locationType: "unlocated",
        locationLabel: null,
        geometry: null,
        evidenceState: "reported",
        rawMeta: { recordKind: "academic", identifiers: { DOI: w.doi ?? null, OpenAlex: w.id ?? null }, fields: { Venue: venue, Type: w.type ?? null, "Cited by": w.cited_by_count ?? null } },
      };
    });
  },
};

// ---------------- NVD CVE (vulnerability records) ----------------
export const nvd: SourceAdapter = {
  manifest: manifest({
    id: "nvd-cve",
    name: "NIST National Vulnerability Database (CVE)",
    family: "NIST",
    category: "cyber",
    description: "CVE vulnerability records with description, CVSS severity, weakness type and NVD analysis status.",
    docsUrl: "https://nvd.nist.gov/developers/vulnerabilities",
    termsUrl: "https://nvd.nist.gov/developers/terms-of-use",
    hosts: ["services.nvd.nist.gov"],
    approvedUse: "Public vulnerability records.",
    probeResult: "HTTP 200 unauthenticated from build container 2026-12-21 (keywordSearch=openssl).",
    cadenceSec: 0,
    staleAfterSec: 86400,
    rateLimit: "Without a key: 5 requests per rolling 30 s (documented); spaced 6 s locally.",
    rights: OPEN_DATA("NIST National Vulnerability Database", "NVD data is a US Government work; NIST asks for attribution and the notice that NVD does not endorse the product."),
    capabilities: { keywordSearch: "native", dateFilter: "native", geographic: "none", history: "Keyword search covers CVEs modified in the last 120 days; exact CVE IDs any year", language: "en" },
    cannot: "Keyword search is limited to the last 120 days of modifications; not exploit intelligence.",
  }),
  request: (ctx) => {
    const id = exactId(ctx, ID_PATTERNS.cve);
    if (id) return { url: `https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=${encodeURIComponent(id.toUpperCase())}`, fetch: { userAgent: ua(ctx), maxBytes: 3_000_000, timeoutMs: 15000 } };
    const end = ctx.now;
    const start = new Date(end.getTime() - 119 * 864e5);
    const iso = (d: Date) => d.toISOString().replace("Z", "").slice(0, 23);
    return {
      url: `https://services.nvd.nist.gov/rest/json/cves/2.0?keywordSearch=${encodeURIComponent(cleanTerms(ctx, 3).join(" ") || "remote code execution")}&lastModStartDate=${iso(start)}&lastModEndDate=${iso(end)}&resultsPerPage=20`,
      fetch: { userAgent: ua(ctx), maxBytes: 5_000_000, timeoutMs: 15000 },
    };
  },
  normalize(body) {
    const d = parseJson(body) as { vulnerabilities?: any[] };
    return collect(Array.isArray(d.vulnerabilities) ? d.vulnerabilities : [], (v) => {
      const c = v.cve ?? {};
      const desc = (Array.isArray(c.descriptions) ? c.descriptions : []).find((x: any) => x.lang === "en")?.value ?? "";
      const m = c.metrics ?? {};
      const metric = (m.cvssMetricV40 ?? m.cvssMetricV31 ?? m.cvssMetricV30 ?? m.cvssMetricV2 ?? [])[0];
      const score = metric?.cvssData?.baseScore ?? null;
      const sev = metric?.cvssData?.baseSeverity ?? metric?.baseSeverity ?? null;
      const cwe = (Array.isArray(c.weaknesses) ? c.weaknesses : []).flatMap((w: any) => (w.description ?? []).map((x: any) => x.value)).filter((x: string) => x && x !== "NVD-CWE-noinfo").slice(0, 3);
      return {
        externalId: String(c.id),
        canonicalUrl: safeUrl(`https://nvd.nist.gov/vuln/detail/${encodeURIComponent(String(c.id))}`),
        publisher: "NIST NVD",
        sourceType: "official",
        category: "vulnerability",
        title: `${c.id}${sev ? ` · ${sev}${score !== null ? ` ${score}` : ""}` : ""} · ${clip(desc, 200) ?? "No description"}`.slice(0, 480),
        excerpt: clip(desc, 900),
        language: "en",
        publishedAt: toIso(c.published ? `${c.published}Z` : null),
        sourceUpdatedAt: toIso(c.lastModified ? `${c.lastModified}Z` : null),
        occurredStart: null,
        occurredEnd: null,
        occurredPrecision: "published-only",
        locationType: "unlocated",
        locationLabel: null,
        geometry: null,
        evidenceState: c.vulnStatus === "Rejected" ? "retracted" : c.vulnStatus === "Analyzed" || c.vulnStatus === "Modified" ? "reported" : "unverified",
        severity: sev ? String(sev).toLowerCase() : "unassessed",
        severityBasis: sev ? `CVSS ${metric?.cvssData?.version ?? ""} base score ${score ?? "?"} (${metric?.source ?? "NVD"})` : null,
        rawMeta: { recordKind: "vulnerability", identifiers: { CVE: c.id }, fields: { "NVD status": c.vulnStatus ?? null, "CVSS score": score, Severity: sev, Weakness: cwe.join(", ") || null } },
      };
    });
  },
};

export const RECORD_ADAPTERS: SourceAdapter[] = [gleif, ror, federalRegister, fdaFood, fdaDrug, fdaDevice, openalex, nvd];
