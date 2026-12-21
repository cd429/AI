/* eslint-disable @typescript-eslint/no-explicit-any -- raw third-party JSON is untyped here; every candidate is validated by the zod Candidate schema in collect() before use. */
import { XMLParser } from "fast-xml-parser";
import type { AdapterContext, SourceAdapter, SourceManifest, SourceRights } from "../types";
import { DISCOVERY_ADAPTERS } from "./discovery";
import { PROVIDER_ADAPTERS } from "../providers";
import { clip, collect, parseJson, safeUrl, stripHtml, toIso, validLonLat } from "./util";

const USGOV_RIGHTS = (attribution: string): SourceRights => ({
  cache: true,
  excerpt: true,
  export: true,
  modelProcessing: true,
  embedding: true,
  translation: true,
  attribution,
  basis: "U.S. federal government work; public domain in the U.S. (17 U.S.C. §105). Attribution retained.",
});

function ua(ctx: AdapterContext) {
  const contact = ctx.contact?.trim();
  return contact ? `NEXAVRYN-personal-research/0.2 (${contact})` : "NEXAVRYN-personal-research/0.2";
}

const base = {
  modes: ["public-research"] as const,
  runnable: true,
  credentialNames: [] as const,
};

// ---------------- USGS earthquakes ----------------
export const usgs: SourceAdapter = {
  manifest: {
    ...base,
    id: "usgs-earthquakes",
    name: "USGS Earthquake Hazards (M2.5+ past day)",
    family: "USGS",
    tier: "P0",
    category: "hazard",
    description: "Official USGS GeoJSON summary feed of earthquakes magnitude 2.5+ in the past day, including revisions.",
    docsUrl: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php",
    termsUrl: "https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits",
    hosts: ["earthquake.usgs.gov"],
    access: "open",
    approvedUse: "Public hazard situational awareness; official geometry and times.",
    reviewState: "reviewed",
    reviewedAt: "2026-12-21",
    probeResult: "HTTP 200 GeoJSON, 35 features (2026-12-21 build probe)",
    cadenceSec: 300,
    staleAfterSec: 1800,
    rateLimit: "Feed regenerates every minute; poll ≤ every 5 min.",
    rights: USGOV_RIGHTS("U.S. Geological Survey"),
    capabilities: { keywordSearch: "local-filter", dateFilter: "local-filter", geographic: "point", history: "Past day only (summary feed)", language: "en" },
    cannot: "Historical search beyond the feed window; magnitudes below 2.5 in this feed.",
  },
  request: (ctx) => ({
    url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson",
    fetch: { userAgent: ua(ctx), allowedMime: /json/, maxBytes: 3_000_000 },
  }),
  normalize(body) {
    const d = parseJson(body) as { features?: unknown[] };
    if (!Array.isArray(d.features)) throw new Error("USGS payload missing features[]");
    return collect(d.features, (f) => {
      const p = f.properties ?? {};
      const ll = validLonLat(f.geometry?.coordinates?.[0], f.geometry?.coordinates?.[1]);
      const mag = typeof p.mag === "number" ? p.mag : null;
      return {
        externalId: String(f.id),
        canonicalUrl: safeUrl(p.url),
        publisher: "U.S. Geological Survey",
        sourceType: "official",
        category: "earthquake",
        title: String(p.title ?? `Earthquake ${p.place ?? ""}`),
        excerpt: clip(`Magnitude ${mag ?? "unknown"} ${p.magType ?? ""} · ${p.place ?? "location text unavailable"} · review status: ${p.status ?? "unknown"}${p.tsunami ? " · tsunami flag set by USGS" : ""}`, 400),
        language: "en",
        publishedAt: toIso(p.time),
        sourceUpdatedAt: toIso(p.updated),
        occurredStart: toIso(p.time),
        occurredEnd: null,
        occurredPrecision: "exact",
        sourceTimezone: "UTC",
        locationType: ll ? "exact-site" : "unlocated",
        locationLabel: p.place ?? null,
        locationSupport: ll ? "USGS epicenter estimate" : null,
        precisionM: null,
        geometry: ll ? { type: "Point", coordinates: ll } : null,
        evidenceState: "reported",
        severity: p.alert ? `PAGER ${p.alert}` : "unassessed",
        severityBasis: p.alert ? "USGS PAGER alert level" : null,
        rawMeta: { mag, magType: p.magType, status: p.status, net: p.net },
      };
    });
  },
};

// ---------------- NWS active alerts ----------------
export const nws: SourceAdapter = {
  manifest: {
    ...base,
    id: "nws-alerts",
    name: "NOAA National Weather Service — active alerts",
    family: "NOAA NWS",
    tier: "P0",
    category: "weather",
    description: "Active official watches, warnings and advisories (CAP) from api.weather.gov.",
    docsUrl: "https://www.weather.gov/documentation/services-web-api",
    termsUrl: "https://www.weather.gov/disclaimer",
    hosts: ["api.weather.gov"],
    access: "open",
    approvedUse: "Official weather alert awareness; never a substitute for official alerting.",
    reviewState: "reviewed",
    reviewedAt: "2026-12-21",
    probeResult: "HTTP 200 GeoJSON, 809 active alerts (2026-12-21). Note: `limit` query param rejected with 400.",
    cadenceSec: 300,
    staleAfterSec: 1800,
    rateLimit: "Undisclosed; NWS asks for a User-Agent with contact. Poll ≤ every 5 min.",
    rights: USGOV_RIGHTS("NOAA National Weather Service"),
    capabilities: { keywordSearch: "local-filter", dateFilter: "local-filter", geographic: "area", history: "Active alerts only", language: "en (some es)" },
    cannot: "Expired alerts history; zone polygons when the alert references zones only (stored as admin-area text).",
  },
  request: (ctx) => ({
    url: "https://api.weather.gov/alerts/active?status=actual",
    fetch: { userAgent: ua(ctx), accept: "application/geo+json", allowedMime: /json/, maxBytes: 12_000_000, timeoutMs: 20000 },
  }),
  normalize(body) {
    const d = parseJson(body) as { features?: unknown[] };
    if (!Array.isArray(d.features)) throw new Error("NWS payload missing features[]");
    return collect(d.features, (f) => {
      const p = f.properties ?? {};
      const g = f.geometry && (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon") ? f.geometry : null;
      return {
        externalId: String(p.id ?? f.id),
        canonicalUrl: safeUrl(f.id ?? p["@id"]),
        publisher: String(p.senderName ?? "National Weather Service"),
        sourceType: "official",
        category: "weather-alert",
        title: String(p.headline ?? p.event ?? "NWS alert"),
        excerpt: clip(stripHtml(p.description), 600),
        language: "en",
        publishedAt: toIso(p.sent),
        sourceUpdatedAt: toIso(p.sent),
        occurredStart: toIso(p.onset ?? p.effective),
        occurredEnd: toIso(p.ends ?? p.expires),
        occurredPrecision: p.onset || p.effective ? "approximate" : "published-only",
        sourceTimezone: null,
        originalTimeText: clip(String(p.onset ?? p.effective ?? ""), 60),
        locationType: g ? "affected-area" : "admin-area",
        locationLabel: clip(String(p.areaDesc ?? ""), 290),
        locationSupport: g ? "NWS alert polygon" : "NWS zone list (no polygon supplied)",
        precisionM: null,
        geometry: g,
        evidenceState: "reported",
        severity: p.severity ? `NWS ${p.severity}` : "unassessed",
        severityBasis: p.severity ? `CAP severity=${p.severity}, certainty=${p.certainty}, urgency=${p.urgency}` : null,
        rawMeta: { event: p.event, certainty: p.certainty, urgency: p.urgency, messageType: p.messageType },
      };
    });
  },
};

// ---------------- GDACS ----------------
const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", processEntities: false, htmlEntities: false, allowBooleanAttributes: true });

export const gdacs: SourceAdapter = {
  manifest: {
    ...base,
    id: "gdacs",
    name: "GDACS — Global Disaster Alert and Coordination System",
    family: "GDACS (EC JRC / UN OCHA)",
    tier: "P0",
    category: "hazard",
    description: "International disaster alerts (earthquake, tropical cyclone, flood, volcano, drought, wildfire) with GDACS alert levels.",
    docsUrl: "https://www.gdacs.org/feed_reference.aspx",
    termsUrl: "https://www.gdacs.org/About/termsofuse.aspx",
    hosts: ["www.gdacs.org"],
    access: "open",
    approvedUse: "International hazard context; GDACS alert level semantics preserved, not reinterpreted.",
    reviewState: "reviewed",
    reviewedAt: "2026-12-21",
    probeResult: "HTTP 200 RSS, 279 items (2026-12-21). Feed declares <copyright>public domain</copyright>.",
    cadenceSec: 900,
    staleAfterSec: 3 * 3600,
    rateLimit: "Poll ≤ every 15 min.",
    rights: { cache: true, excerpt: true, export: true, modelProcessing: true, embedding: true, translation: true, attribution: "GDACS — Global Disaster Alert and Coordination System", basis: "Feed copyright element: public domain; attribution retained per GDACS terms." },
    capabilities: { keywordSearch: "local-filter", dateFilter: "local-filter", geographic: "point", history: "Recent alerts in feed window", language: "en" },
    cannot: "Impact estimates beyond GDACS model outputs; alert levels are model-based, not observed damage.",
  },
  request: (ctx) => ({ url: "https://www.gdacs.org/xml/rss.xml", fetch: { userAgent: ua(ctx), allowedMime: /xml/, maxBytes: 4_000_000 } }),
  normalize(body) {
    if (/<!ENTITY/i.test(body)) throw new Error("XML entity declarations are rejected");
    const d = xml.parse(body);
    const items = d?.rss?.channel?.item;
    const arr: unknown[] = Array.isArray(items) ? items : items ? [items] : [];
    return collect(arr, (it) => {
      const ll = validLonLat(it["geo:Point"]?.["geo:long"], it["geo:Point"]?.["geo:lat"]);
      const level = String(it["gdacs:alertlevel"] ?? "");
      const country = String(it["gdacs:country"] ?? "");
      return {
        externalId: String(it.guid?.["#text"] ?? it.guid ?? `${it["gdacs:eventtype"]}-${it["gdacs:eventid"]}-${it["gdacs:episodeid"]}`),
        canonicalUrl: safeUrl(it.link),
        publisher: "GDACS",
        sourceType: "official",
        category: `disaster-${String(it["gdacs:eventtype"] ?? "other").toLowerCase()}`,
        title: stripHtml(String(it.title ?? "GDACS alert")),
        excerpt: clip(stripHtml(String(it.description ?? "")), 500),
        language: "en",
        publishedAt: toIso(it.pubDate),
        sourceUpdatedAt: toIso(it["gdacs:datemodified"] ?? it.pubDate),
        occurredStart: toIso(it["gdacs:fromdate"]),
        occurredEnd: toIso(it["gdacs:todate"]),
        occurredPrecision: it["gdacs:fromdate"] ? "approximate" : "published-only",
        sourceTimezone: "UTC",
        locationType: ll ? "approximate" : country ? "country" : "unlocated",
        locationLabel: country || null,
        locationSupport: ll ? "GDACS event reference point" : null,
        precisionM: null,
        geometry: ll ? { type: "Point", coordinates: ll } : null,
        evidenceState: "reported",
        severity: level ? `GDACS ${level}` : "unassessed",
        severityBasis: level ? "GDACS alert level (model-based potential impact)" : null,
        rawMeta: { eventtype: it["gdacs:eventtype"], eventid: it["gdacs:eventid"], iscurrent: it["gdacs:iscurrent"] },
      };
    });
  },
};

// ---------------- NASA EONET ----------------
export const eonet: SourceAdapter = {
  manifest: {
    ...base,
    id: "nasa-eonet",
    name: "NASA EONET — natural event tracker (open events)",
    family: "NASA",
    tier: "P0",
    category: "hazard",
    description: "Curated natural-event metadata (wildfires, storms, volcanoes, sea ice) with provider links.",
    docsUrl: "https://eonet.gsfc.nasa.gov/docs/v3",
    termsUrl: "https://www.nasa.gov/nasa-brand-center/images-and-media/",
    hosts: ["eonet.gsfc.nasa.gov"],
    access: "open",
    approvedUse: "Natural-event context; geometry is EONET's latest reported point.",
    reviewState: "reviewed",
    reviewedAt: "2026-12-21",
    probeResult: "HTTP 200 JSON (content-type rss+xml header but JSON body), 50 events (2026-12-21).",
    cadenceSec: 3600,
    staleAfterSec: 12 * 3600,
    rateLimit: "Poll ≤ hourly.",
    rights: USGOV_RIGHTS("NASA Earth Observatory Natural Event Tracker (EONET)"),
    capabilities: { keywordSearch: "local-filter", dateFilter: "native", geographic: "point", history: "Open events; closed events via API params", language: "en" },
    cannot: "Fire perimeters or damage; points are curated references, not live detections.",
  },
  request: (ctx) => ({ url: "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=100", fetch: { userAgent: ua(ctx), maxBytes: 3_000_000 } }),
  normalize(body) {
    const d = parseJson(body) as { events?: unknown[] };
    if (!Array.isArray(d.events)) throw new Error("EONET payload missing events[]");
    return collect(d.events, (e) => {
      const geoms: any[] = Array.isArray(e.geometry) ? e.geometry : [];
      const last = geoms[geoms.length - 1];
      const ll = last?.type === "Point" ? validLonLat(last.coordinates?.[0], last.coordinates?.[1]) : null;
      const cat = e.categories?.[0]?.id ?? "natural-event";
      return {
        externalId: String(e.id),
        canonicalUrl: safeUrl(e.sources?.[0]?.url) ?? safeUrl(e.link),
        publisher: `NASA EONET${e.sources?.[0]?.id ? ` via ${e.sources[0].id}` : ""}`,
        sourceType: "official",
        category: `natural-${cat}`,
        title: String(e.title),
        excerpt: clip(e.description ? stripHtml(e.description) : `${e.categories?.[0]?.title ?? "Event"}${last?.magnitudeValue ? ` · ${last.magnitudeValue} ${last.magnitudeUnit ?? ""}` : ""} · ${geoms.length} geometry observation(s)`, 400),
        language: "en",
        publishedAt: toIso(geoms[0]?.date),
        sourceUpdatedAt: toIso(last?.date),
        occurredStart: toIso(geoms[0]?.date),
        occurredEnd: toIso(e.closed),
        occurredPrecision: geoms[0]?.date ? "approximate" : "unknown",
        sourceTimezone: "UTC",
        locationType: ll ? "approximate" : "unlocated",
        locationLabel: null,
        locationSupport: ll ? "EONET most recent geometry point" : null,
        precisionM: null,
        geometry: ll ? { type: "Point", coordinates: ll } : null,
        evidenceState: "reported",
        rawMeta: { category: cat, observations: geoms.length },
      };
    });
  },
};

// ---------------- CISA KEV ----------------
export const kev: SourceAdapter = {
  manifest: {
    ...base,
    id: "cisa-kev",
    name: "CISA Known Exploited Vulnerabilities catalog",
    family: "CISA",
    tier: "P0",
    category: "cyber",
    description: "Defensive catalog of vulnerabilities known to be exploited, with required mitigation references. Informational only.",
    docsUrl: "https://www.cisa.gov/known-exploited-vulnerabilities-catalog",
    termsUrl: "https://www.cisa.gov/privacy-policy",
    hosts: ["www.cisa.gov"],
    access: "open",
    approvedUse: "Defensive awareness only; no exploit material is fetched or stored.",
    reviewState: "reviewed",
    reviewedAt: "2026-12-21",
    probeResult: "HTTP 200 JSON, ~2 MB (2026-12-21).",
    cadenceSec: 6 * 3600,
    staleAfterSec: 48 * 3600,
    rateLimit: "Catalog updates a few times per week; poll ≤ every 6 h.",
    rights: USGOV_RIGHTS("Cybersecurity and Infrastructure Security Agency"),
    capabilities: { keywordSearch: "local-filter", dateFilter: "local-filter", geographic: "none", history: "Entire catalog (latest 200 kept)", language: "en" },
    cannot: "Location (not geographic); exploit details.",
  },
  request: (ctx) => ({ url: "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json", fetch: { userAgent: ua(ctx), maxBytes: 6_000_000, allowedMime: /json/ } }),
  normalize(body) {
    const d = parseJson(body) as { vulnerabilities?: any[] };
    if (!Array.isArray(d.vulnerabilities)) throw new Error("KEV payload missing vulnerabilities[]");
    const recent = [...d.vulnerabilities].sort((a, b) => String(b.dateAdded).localeCompare(String(a.dateAdded))).slice(0, 200);
    return collect(recent, (v) => ({
      externalId: String(v.cveID),
      canonicalUrl: `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(String(v.cveID))}`,
      publisher: "CISA",
      sourceType: "official",
      category: "cyber-kev",
      title: `${v.cveID}: ${v.vendorProject} ${v.product} — ${v.vulnerabilityName}`.slice(0, 480),
      excerpt: clip(`${v.shortDescription ?? ""} Required action: ${v.requiredAction ?? "see catalog"} (due ${v.dueDate ?? "n/a"}).`, 600),
      language: "en",
      publishedAt: toIso(v.dateAdded),
      sourceUpdatedAt: toIso(v.dateAdded),
      occurredStart: toIso(v.dateAdded),
      occurredEnd: null,
      occurredPrecision: "date",
      sourceTimezone: null,
      locationType: "unlocated",
      locationLabel: null,
      geometry: null,
      evidenceState: "reported",
      rawMeta: { ransomware: v.knownRansomwareCampaignUse },
    }));
  },
};

// ---------------- NHC ----------------
export const nhc: SourceAdapter = {
  manifest: {
    ...base,
    id: "nhc-storms",
    name: "NOAA National Hurricane Center — active storms",
    family: "NOAA NHC",
    tier: "P0",
    category: "weather",
    description: "Active tropical cyclones in NHC areas (Atlantic, East/Central Pacific). Forecast data is not an event footprint.",
    docsUrl: "https://www.nhc.noaa.gov/gis/",
    termsUrl: "https://www.weather.gov/disclaimer",
    hosts: ["www.nhc.noaa.gov"],
    access: "open",
    approvedUse: "Tropical cyclone context. Forecast cone ≠ affected area.",
    reviewState: "reviewed",
    reviewedAt: "2026-12-21",
    probeResult: "HTTP 200 JSON, activeStorms: [] (no active storms on 2026-12-21; off-season).",
    cadenceSec: 1800,
    staleAfterSec: 6 * 3600,
    rateLimit: "Advisories every 3–6 h; poll ≤ every 30 min.",
    rights: USGOV_RIGHTS("NOAA National Hurricane Center"),
    capabilities: { keywordSearch: "local-filter", dateFilter: "none", geographic: "point", history: "Active storms only", language: "en" },
    cannot: "Historical storms; storms outside NHC basins (see GDACS).",
  },
  request: (ctx) => ({ url: "https://www.nhc.noaa.gov/CurrentStorms.json", fetch: { userAgent: ua(ctx), allowedMime: /json/ } }),
  normalize(body) {
    const d = parseJson(body) as { activeStorms?: any[] };
    if (!Array.isArray(d.activeStorms)) throw new Error("NHC payload missing activeStorms[]");
    return collect(d.activeStorms, (s) => {
      const ll = validLonLat(s.longitudeNumeric, s.latitudeNumeric);
      return {
        externalId: String(s.id ?? s.binNumber),
        canonicalUrl: safeUrl(s.publicAdvisory?.url) ?? "https://www.nhc.noaa.gov/",
        publisher: "NOAA National Hurricane Center",
        sourceType: "official",
        category: "tropical-cyclone",
        title: `${s.classification ?? "Tropical cyclone"} ${s.name ?? ""}`.trim(),
        excerpt: clip(`Intensity ${s.intensity ?? "?"} kt, pressure ${s.pressure ?? "?"} mb, movement ${s.movementDir ?? "?"}° at ${s.movementSpeed ?? "?"} mph (NHC advisory position, not a footprint).`, 300),
        language: "en",
        publishedAt: toIso(s.lastUpdate),
        sourceUpdatedAt: toIso(s.lastUpdate),
        occurredStart: toIso(s.lastUpdate),
        occurredEnd: null,
        occurredPrecision: "approximate",
        locationType: ll ? "approximate" : "unlocated",
        locationLabel: null,
        locationSupport: ll ? "NHC advisory center position" : null,
        geometry: ll ? { type: "Point", coordinates: ll } : null,
        evidenceState: "reported",
        rawMeta: {},
      };
    });
  },
};

// ---------------- U.S. State Dept travel advisories ----------------
export const stateTravel: SourceAdapter = {
  manifest: {
    ...base,
    id: "state-travel-advisories",
    name: "U.S. Department of State — travel advisories",
    family: "U.S. Department of State",
    tier: "P0",
    category: "advisory",
    description: "Country-level official travel advisory levels and summaries. Country-only geography (no exact pins).",
    docsUrl: "https://travel.state.gov/content/travel/en/traveladvisories/traveladvisories.html",
    termsUrl: "https://www.state.gov/copyright-information",
    hosts: ["cadataapi.state.gov"],
    access: "open",
    approvedUse: "Country-level advisory context; not a risk score.",
    reviewState: "reviewed",
    reviewedAt: "2026-12-21",
    probeResult: "HTTP 200 JSON, 218 advisories (2026-12-21) from cadataapi.state.gov.",
    cadenceSec: 12 * 3600,
    staleAfterSec: 72 * 3600,
    rateLimit: "Advisories change infrequently; poll ≤ every 12 h.",
    rights: USGOV_RIGHTS("U.S. Department of State, Bureau of Consular Affairs"),
    capabilities: { keywordSearch: "local-filter", dateFilter: "local-filter", geographic: "country", history: "Current advisory per country", language: "en" },
    cannot: "Sub-national precision; historical advisory changes.",
  },
  request: (ctx) => ({ url: "https://cadataapi.state.gov/api/TravelAdvisories", fetch: { userAgent: ua(ctx), allowedMime: /json/, maxBytes: 3_000_000 } }),
  normalize(body) {
    const d = parseJson(body);
    if (!Array.isArray(d)) throw new Error("State Dept payload is not an array");
    return collect(d, (a) => {
      const title = stripHtml(String(a.Title ?? ""));
      const country = title.split(" - ")[0]?.trim() || null;
      const level = title.match(/Level\s*(\d)/i)?.[1];
      return {
        externalId: String(a.id ?? a.Link),
        canonicalUrl: safeUrl(a.Link),
        publisher: "U.S. Department of State",
        sourceType: "official",
        category: "travel-advisory",
        title,
        excerpt: clip(stripHtml(String(a.Summary ?? "")), 500),
        language: "en",
        publishedAt: toIso(a.Published),
        sourceUpdatedAt: toIso(a.Updated ?? a.Published),
        occurredStart: null,
        occurredEnd: null,
        occurredPrecision: "published-only",
        locationType: "country",
        locationLabel: country,
        locationSupport: "Country named in advisory title",
        geometry: null,
        evidenceState: "reported",
        severity: level ? `Advisory level ${level}` : "unassessed",
        severityBasis: level ? "State Department advisory level as published" : null,
        rawMeta: { categories: a.Category },
      };
    });
  },
};

// ---------------- WHO Disease Outbreak News ----------------
export const whoDon: SourceAdapter = {
  manifest: {
    ...base,
    id: "who-don",
    name: "WHO Disease Outbreak News",
    family: "World Health Organization",
    tier: "P0",
    category: "health",
    description: "Official WHO outbreak notices. Country-level geography only.",
    docsUrl: "https://www.who.int/emergencies/disease-outbreak-news",
    termsUrl: "https://www.who.int/about/policies/publishing/copyright",
    hosts: ["www.who.int"],
    access: "open",
    approvedUse: "Aggregate public-health context with link to WHO; short excerpt only.",
    reviewState: "reviewed",
    reviewedAt: "2026-12-21",
    probeResult: "HTTP 200 OData JSON (2026-12-21).",
    cadenceSec: 6 * 3600,
    staleAfterSec: 7 * 86400,
    rateLimit: "Low volume; poll ≤ every 6 h.",
    rights: { cache: true, excerpt: true, export: true, modelProcessing: false, embedding: false, translation: false, attribution: "World Health Organization", basis: "WHO copyright policy (generally CC BY-NC-SA 3.0 IGO); short excerpt + link; model processing disabled pending owner review." },
    capabilities: { keywordSearch: "local-filter", dateFilter: "native", geographic: "country", history: "Latest 25 notices", language: "en" },
    cannot: "Case-level data; sub-national geography.",
  },
  request: (ctx) => ({
    url: "https://www.who.int/api/news/diseaseoutbreaknews?sf_culture=en&$top=25&$orderby=PublicationDateAndTime%20desc",
    fetch: { userAgent: ua(ctx), allowedMime: /json/, maxBytes: 4_000_000 },
  }),
  normalize(body) {
    const d = parseJson(body) as { value?: any[] };
    if (!Array.isArray(d.value)) throw new Error("WHO payload missing value[]");
    return collect(d.value, (v) => {
      const title = stripHtml(String(v.OverrideTitle || v.Title || "WHO Disease Outbreak News"));
      const country = title.includes(" - ") ? title.split(" - ").slice(-1)[0]!.trim() : null;
      return {
        externalId: String(v.Id),
        canonicalUrl: v.UrlName ? `https://www.who.int/emergencies/disease-outbreak-news/item/${encodeURIComponent(String(v.UrlName))}` : null,
        publisher: "World Health Organization",
        sourceType: "official",
        category: "health-outbreak",
        title,
        excerpt: clip(stripHtml(String(v.Summary ?? v.Overview ?? "")), 400),
        language: "en",
        publishedAt: toIso(v.PublicationDateAndTime ?? v.PublicationDate),
        sourceUpdatedAt: toIso(v.LastModified),
        occurredStart: null,
        occurredEnd: null,
        occurredPrecision: "published-only",
        locationType: country ? "country" : "unlocated",
        locationLabel: country,
        locationSupport: country ? "Country named in notice title" : null,
        geometry: null,
        evidenceState: "reported",
        rawMeta: { donId: v.DonId },
      };
    });
  },
};

// ---------------- NOAA SWPC alerts ----------------
export const swpc: SourceAdapter = {
  manifest: {
    ...base,
    id: "noaa-swpc",
    name: "NOAA Space Weather Prediction Center — alerts",
    family: "NOAA SWPC",
    tier: "P0",
    category: "space-weather",
    description: "Space weather watches, warnings and alerts (geomagnetic, radiation, radio blackout). Global, not geographic.",
    docsUrl: "https://www.swpc.noaa.gov/content/data-access",
    termsUrl: "https://www.weather.gov/disclaimer",
    hosts: ["services.swpc.noaa.gov"],
    access: "open",
    approvedUse: "Space weather context.",
    reviewState: "reviewed",
    reviewedAt: "2026-12-21",
    probeResult: "HTTP 200 JSON (2026-12-21).",
    cadenceSec: 900,
    staleAfterSec: 6 * 3600,
    rateLimit: "Poll ≤ every 15 min.",
    rights: USGOV_RIGHTS("NOAA Space Weather Prediction Center"),
    capabilities: { keywordSearch: "local-filter", dateFilter: "local-filter", geographic: "none", history: "Recent messages", language: "en" },
    cannot: "Geographic impact areas.",
  },
  request: (ctx) => ({ url: "https://services.swpc.noaa.gov/products/alerts.json", fetch: { userAgent: ua(ctx), allowedMime: /json/ } }),
  normalize(body) {
    const d = parseJson(body);
    if (!Array.isArray(d)) throw new Error("SWPC payload is not an array");
    return collect(d.slice(0, 60), (m) => {
      const msg = String(m.message ?? "");
      const headline = msg.split(/\r?\n/).map((l) => l.trim()).find((l) => /^(WARNING|ALERT|WATCH|SUMMARY|EXTENDED WARNING|CANCEL)/i.test(l)) ?? `SWPC message ${m.product_id}`;
      const issued = toIso(String(m.issue_datetime ?? "").replace(" ", "T") + "Z");
      return {
        externalId: `${m.product_id}-${m.issue_datetime}`,
        canonicalUrl: "https://www.swpc.noaa.gov/products/alerts-watches-and-warnings",
        publisher: "NOAA Space Weather Prediction Center",
        sourceType: "official",
        category: "space-weather",
        title: headline.slice(0, 300),
        excerpt: clip(msg.replace(/\s+/g, " "), 500),
        language: "en",
        publishedAt: issued,
        sourceUpdatedAt: issued,
        occurredStart: null,
        occurredEnd: null,
        occurredPrecision: "published-only",
        locationType: "unlocated",
        locationLabel: null,
        geometry: null,
        evidenceState: "reported",
        rawMeta: { productId: m.product_id },
      };
    });
  },
};

// ---------------- EMSC (P1: rights review pending) ----------------
export const emsc: SourceAdapter = {
  manifest: {
    ...base,
    id: "emsc-seismic",
    name: "EMSC Seismic Portal (FDSN event service)",
    family: "EMSC",
    tier: "P1",
    category: "hazard",
    description: "European-Mediterranean Seismological Centre event service; complementary independent seismic reports.",
    docsUrl: "https://www.seismicportal.eu/fdsn-wsevent.html",
    termsUrl: "https://www.emsc-csem.org/about/",
    hosts: ["www.seismicportal.eu"],
    access: "open",
    approvedUse: "Metadata-only until owner reviews EMSC terms for redisplay.",
    reviewState: "needs-review",
    reviewedAt: "2026-12-21",
    probeResult: "HTTP 200 JSON (2026-12-21). Redisplay terms not confirmed — metadata/link only.",
    cadenceSec: 600,
    staleAfterSec: 3600,
    rateLimit: "Poll ≤ every 10 min, limit 100.",
    rights: { cache: true, excerpt: false, export: false, modelProcessing: false, embedding: false, translation: false, attribution: "EMSC-CSEM", basis: "Terms not yet reviewed; metadata and link only." },
    capabilities: { keywordSearch: "local-filter", dateFilter: "native", geographic: "point", history: "FDSN query window", language: "en" },
    cannot: "Excerpts or export until reviewed.",
  },
  request: (ctx) => ({ url: "https://www.seismicportal.eu/fdsnws/event/1/query?limit=100&format=json&minmag=3", fetch: { userAgent: ua(ctx), allowedMime: /json/ } }),
  normalize(body) {
    const d = parseJson(body) as { features?: any[] };
    if (!Array.isArray(d.features)) throw new Error("EMSC payload missing features[]");
    return collect(d.features, (f) => {
      const p = f.properties ?? {};
      const ll = validLonLat(p.lon, p.lat);
      return {
        externalId: String(f.id ?? p.unid),
        canonicalUrl: p.unid ? `https://www.seismicportal.eu/eventdetails.html?unid=${encodeURIComponent(p.unid)}` : null,
        publisher: "EMSC",
        sourceType: "official",
        category: "earthquake",
        title: `M${p.mag ?? "?"} ${String(p.flynn_region ?? "Earthquake").toLowerCase().replace(/\b\w/g, (c: string) => c.toUpperCase())}`,
        excerpt: null,
        language: "en",
        publishedAt: toIso(p.time),
        sourceUpdatedAt: toIso(p.lastupdate),
        occurredStart: toIso(p.time),
        occurredEnd: null,
        occurredPrecision: "exact",
        locationType: ll ? "exact-site" : "unlocated",
        locationLabel: p.flynn_region ?? null,
        locationSupport: ll ? "EMSC epicenter estimate" : null,
        geometry: ll ? { type: "Point", coordinates: ll } : null,
        evidenceState: "reported",
        rawMeta: { mag: p.mag, auth: p.auth },
      };
    });
  },
};

// ---------------- GDELT DOC 2.0 (P1, query-driven) ----------------
export const gdelt: SourceAdapter = {
  manifest: {
    ...base,
    id: "gdelt-doc",
    name: "GDELT DOC 2.0 article search",
    family: "GDELT Project",
    tier: "P1",
    category: "news",
    description: "Discovery of worldwide news article links and metadata (title, domain, date). Not a complete news archive; no article bodies.",
    docsUrl: "https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/",
    termsUrl: "https://www.gdeltproject.org/about.html#termsofuse",
    hosts: ["api.gdeltproject.org"],
    access: "open",
    approvedUse: "Link and metadata discovery only; article text stays with the publisher.",
    reviewState: "reviewed",
    reviewedAt: "2026-12-21",
    probeResult: "Build container egress is rate-limited by GDELT (HTTP 429, shared IP); verify from the deployed host.",
    cadenceSec: 900,
    staleAfterSec: 3600,
    rateLimit: "GDELT asks for ≤1 request / 5 s.",
    rights: { cache: true, excerpt: false, export: true, modelProcessing: false, embedding: false, translation: false, attribution: "GDELT Project; article rights belong to each publisher", basis: "GDELT terms allow use with attribution; publisher article content not copied." },
    capabilities: { keywordSearch: "native", dateFilter: "native", geographic: "none", history: "Rolling ~3 months", language: "multilingual (source language preserved)" },
    cannot: "Article bodies, paywalled content, full coverage of all outlets.",
  },
  request: (ctx) => {
    const terms = (ctx.query?.terms ?? []).filter(Boolean).slice(0, 6).map((t) => (/\s/.test(t) ? `"${t.replace(/"/g, "")}"` : t.replace(/[^\p{L}\p{N}-]/gu, "")));
    const qstr = terms.length ? terms.join(" ") : "disaster";
    return {
      url: `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(qstr)}&mode=artlist&format=json&maxrecords=50&timespan=3d&sort=datedesc`,
      fetch: { userAgent: ua(ctx), maxBytes: 2_000_000, timeoutMs: 18000 },
    };
  },
  normalize(body) {
    const d = parseJson(body) as { articles?: any[] };
    const arts = Array.isArray(d.articles) ? d.articles : [];
    return collect(arts, (a) => {
      const seen = String(a.seendate ?? "");
      const iso = /^\d{8}T\d{6}Z$/.test(seen) ? `${seen.slice(0, 4)}-${seen.slice(4, 6)}-${seen.slice(6, 8)}T${seen.slice(9, 11)}:${seen.slice(11, 13)}:${seen.slice(13, 15)}Z` : null;
      return {
        externalId: String(a.url),
        canonicalUrl: safeUrl(a.url),
        publisher: String(a.domain ?? "unknown publisher"),
        sourceType: "publisher",
        category: "news",
        title: stripHtml(String(a.title ?? "")).slice(0, 480) || "(untitled)",
        excerpt: null,
        language: String(a.language ?? "en").slice(0, 12).toLowerCase(),
        publishedAt: iso,
        sourceUpdatedAt: iso,
        occurredStart: null,
        occurredEnd: null,
        occurredPrecision: "published-only",
        locationType: a.sourcecountry ? "mentioned" : "unlocated",
        locationLabel: a.sourcecountry ? `Publisher country: ${a.sourcecountry}` : null,
        geometry: null,
        evidenceState: "reported",
        rawMeta: { seendate: seen },
      };
    });
  },
};

export const LIVE_ADAPTERS: SourceAdapter[] = [usgs, nws, gdacs, eonet, kev, nhc, stateTravel, whoDon, swpc, emsc, gdelt, ...DISCOVERY_ADAPTERS, ...PROVIDER_ADAPTERS];

export function liveManifest(id: string): SourceManifest | undefined {
  return LIVE_ADAPTERS.find((a) => a.manifest.id === id)?.manifest;
}
