import type { SourceManifest, SourceRights } from "./types";
import { LIVE_ADAPTERS } from "./adapters/live";

const NO_RIGHTS: SourceRights = {
  cache: false,
  excerpt: false,
  export: false,
  modelProcessing: false,
  embedding: false,
  translation: false,
  attribution: "",
  basis: "Not connected; no data retained.",
};

const FIXTURE_RIGHTS: SourceRights = {
  cache: true,
  excerpt: true,
  export: true,
  modelProcessing: true,
  embedding: true,
  translation: true,
  attribution: "NEXAVRYN synthetic training fixture (fictional)",
  basis: "Generated for this project; fictional.",
};

type Stub = Pick<SourceManifest, "id" | "name" | "family" | "tier" | "category" | "description" | "docsUrl" | "access" | "reviewState" | "cannot" | "approvedUse"> &
  Partial<SourceManifest>;

function stub(s: Stub): SourceManifest {
  return {
    termsUrl: null,
    hosts: [],
    credentialNames: [],
    reviewedAt: "2026-12-21",
    probeResult: "Not probed — not runnable in this build.",
    cadenceSec: 0,
    staleAfterSec: 0,
    rateLimit: "n/a",
    rights: NO_RIGHTS,
    capabilities: { keywordSearch: "none", dateFilter: "none", geographic: "none", history: "n/a", language: "n/a" },
    modes: ["public-research"],
    runnable: false,
    ...s,
  };
}

/** Registry entries without a runnable adapter: honest configuration/approval/unsupported states. */
const CONDITIONAL: SourceManifest[] = [
  stub({ id: "nasa-firms", name: "NASA FIRMS active fire detections", family: "NASA", tier: "P1", category: "hazard", description: "Satellite thermal hotspot detections (environmental; not proof of cause).", docsUrl: "https://firms.modaps.eosdis.nasa.gov/api/", access: "free-key", credentialNames: ["FIRMS_MAP_KEY"], reviewState: "needs-review", cannot: "Runs only after a free MAP_KEY is configured and the owner approves.", approvedUse: "Environmental hotspot context." }),
  stub({ id: "nasa-gibs", name: "NASA GIBS dated imagery layers", family: "NASA", tier: "P1", category: "imagery", description: "Time-dated Earth observation tiles. Requires tile host allowance (gibs.earthdata.nasa.gov is not reachable from this build environment).", docsUrl: "https://nasa-gibs.github.io/gibs-api-docs/access-basics/", access: "open", reviewState: "needs-review", cannot: "Not live satellite; acquisition date and resolution must be labeled. Host not allowlisted in build sandbox.", approvedUse: "Dated environmental imagery." }),
  stub({ id: "reliefweb", name: "ReliefWeb (OCHA) reports API", family: "UN OCHA", tier: "P1", category: "news", description: "Humanitarian situation reports. Requires an approved appname.", docsUrl: "https://apidoc.reliefweb.int/", access: "approval", credentialNames: ["RELIEFWEB_APPNAME"], reviewState: "needs-review", cannot: "Rights vary per report; disabled until appname approved.", approvedUse: "Humanitarian context." }),
  stub({ id: "openfema", name: "OpenFEMA disaster declarations", family: "FEMA", tier: "P1", category: "reference", description: "Published declarations; historical/context, not dispatch.", docsUrl: "https://www.fema.gov/about/openfema/api", access: "open", reviewState: "needs-review", cannot: "Host www.fema.gov not reachable from build sandbox; adapter not shipped.", approvedUse: "Disaster declaration context." }),
  stub({ id: "bluesky", name: "Bluesky public AppView search", family: "Bluesky", tier: "P1", category: "community", description: "Public topic search. Build probe of searchPosts returned HTTP 403.", docsUrl: "https://docs.bsky.app/docs/advanced-guides/api-directory", access: "approval", reviewState: "needs-review", cannot: "Unauthenticated search returned 403 at build time; requires account session — not configured.", approvedUse: "Public topic discovery only." }),
  stub({ id: "youtube", name: "YouTube Data API", family: "Google", tier: "P1", category: "community", description: "Metadata/topic search and links; no downloading or transcription.", docsUrl: "https://developers.google.com/youtube/data/getting-started", access: "free-key", credentialNames: ["YOUTUBE_API_KEY"], reviewState: "needs-review", cannot: "Requires API key + quota; not configured.", approvedUse: "Public topic metadata." }),
  stub({ id: "x-api", name: "X API recent search", family: "X Corp", tier: "P2", category: "community", description: "Paid developer entitlement required.", docsUrl: "https://docs.x.com/x-api/posts/search/introduction", access: "licensed", credentialNames: ["X_API_BEARER_TOKEN"], reviewState: "needs-review", cannot: "Requires paid entitlement and policy approval. Disabled.", approvedUse: "Public institutional statements only." }),
  stub({ id: "reddit", name: "Reddit Data API", family: "Reddit", tier: "P2", category: "community", description: "Developer access approval required under Responsible Builder Policy.", docsUrl: "https://redditinc.com/policies/data-api-terms", access: "approval", reviewState: "needs-review", cannot: "Not approved for this use. Disabled.", approvedUse: "Public topic discussion only." }),
  stub({ id: "meta-content-library", name: "Meta Content Library", family: "Meta", tier: "P2", category: "community", description: "Eligibility-limited research product in approved environments.", docsUrl: "https://developers.facebook.com/documentation/meta-content-library/get-access", access: "approval", reviewState: "unsupported", cannot: "Unsupported for this personal project; there is no general public Facebook/Instagram search API.", approvedUse: "—" }),
  stub({ id: "tiktok", name: "TikTok Research API", family: "TikTok", tier: "P2", category: "community", description: "Research approval required.", docsUrl: "https://developers.tiktok.com/", access: "approval", reviewState: "unsupported", cannot: "Unsupported for this project.", approvedUse: "—" }),
  stub({ id: "telegram", name: "Telegram / messaging platforms", family: "Telegram", tier: "P2", category: "community", description: "Private chats/groups are never acquired.", docsUrl: null, access: "none", reviewState: "unsupported", cannot: "Unsupported: no bulk channel harvesting or private content.", approvedUse: "—" }),
  stub({ id: "acled", name: "ACLED conflict data", family: "ACLED", tier: "P2", category: "licensed", description: "Authenticated access with usage terms.", docsUrl: "https://acleddata.com/api-documentation/getting-started", access: "licensed", reviewState: "needs-review", cannot: "Requires account and terms acceptance. Disabled.", approvedUse: "Historical aggregate context." }),
  stub({ id: "licensed-intel", name: "Licensed intelligence feeds (Dataminr, Factal, Seerist, …)", family: "Commercial", tier: "P2", category: "licensed", description: "Commercial products; no customer API is assumed.", docsUrl: null, access: "licensed", reviewState: "unsupported", cannot: "Requires contract and intended-use review. Disabled.", approvedUse: "—" }),
  stub({ id: "courtlistener", name: "CourtListener court opinions & dockets (Free Law Project)", family: "Free Law Project", tier: "P1", category: "court", description: "Published US court opinions and RECAP dockets. Search API requires a free account token.", docsUrl: "https://www.courtlistener.com/help/api/rest/", access: "free-key", credentialNames: ["COURTLISTENER_API_TOKEN"], reviewState: "needs-review", cannot: "Disabled until the owner adds a free CourtListener token in Vercel. Case-topic search only; never a person-lookup tool.", approvedUse: "Public court publications by topic or docket number." }),
  stub({ id: "sec-edgar", name: "SEC EDGAR company filings", family: "US SEC", tier: "P1", category: "registry", description: "Public company filings and company facts. SEC requires a declared User-Agent with a real contact address.", docsUrl: "https://www.sec.gov/search-filings/edgar-application-programming-interfaces", access: "open", reviewState: "needs-review", cannot: "Disabled until SOURCE_HTTP_CONTACT is set to the owner's own contact address (SEC fair-access rule).", approvedUse: "Public company filings." }),
  stub({ id: "opencorporates", name: "OpenCorporates company registry", family: "OpenCorporates", tier: "P2", category: "registry", description: "Aggregated national company registers. API access needs an approved key.", docsUrl: "https://api.opencorporates.com/documentation/API-Reference", access: "licensed", reviewState: "needs-review", cannot: "Requires an API key and terms review. Disabled.", approvedUse: "Company registration records." }),
  stub({ id: "people-search", name: "People-search / data-broker sites (TruePeopleSearch, Spokeo, Whitepages, …)", family: "Data brokers", tier: "P2", category: "licensed", description: "Private-person address, phone, relative and associate profiles.", docsUrl: null, access: "none", reviewState: "unsupported", cannot: "Unsupported by design: NEXAVRYN does not compile profiles of private individuals or scrape people-search sites.", approvedUse: "—" }),
  stub({ id: "restricted-agency", name: "Restricted law-enforcement systems (NCIC, state CJIS, NLETS)", family: "Government (restricted)", tier: "P2", category: "licensed", description: "Agency-only criminal justice systems.", docsUrl: null, access: "none", reviewState: "unsupported", cannot: "Not connected and not connectable from this deployment. Requires an agency-controlled deployment — see docs/LAW_ENFORCEMENT_DEPLOYMENT_ARCHITECTURE.md.", approvedUse: "—" }),
  stub({ id: "agency-rms", name: "Agency records management system (RMS) integration", family: "Agency", tier: "P2", category: "licensed", integration: "agency-rms", description: "Connector slot for an agency's own RMS through its documented API, under agency authorization.", docsUrl: null, access: "licensed", credentialNames: ["AGENCY_RMS_CLIENT_ID", "AGENCY_RMS_CLIENT_SECRET"], reviewState: "needs-review", cannot: "Not Connected. Requires the agency deployment (docs/LAW_ENFORCEMENT_DEPLOYMENT_ARCHITECTURE.md), agency-issued credentials and a signed authorization. Never available on the public deployment.", approvedUse: "Agency-authorized case work only." }),
  stub({ id: "external-portal", name: "Approved external investigative search portal", family: "Third party", tier: "P2", category: "licensed", integration: "external-portal", description: "Connector slot for a portal that offers a documented API and grants written authorization. Screen-scraping, CAPTCHA solving or shared logins are never used.", docsUrl: null, access: "licensed", reviewState: "needs-review", cannot: "Not Connected. No portal has granted API access to this deployment.", approvedUse: "As permitted by the portal's written terms." }),
  stub({ id: "commercial-licensed", name: "Commercially licensed data provider (template)", family: "Commercial", tier: "P2", category: "licensed", integration: "commercial-licensed", description: "Connector slot for a licensed provider under contract, with permissible-purpose checks and per-search cost reporting.", docsUrl: null, access: "licensed", credentialNames: ["COMMERCIAL_PROVIDER_API_KEY"], reviewState: "needs-review", cannot: "Not Connected. No contract or credentials configured; no searches are sent and no charges can occur.", approvedUse: "Contract-defined permissible purposes only." }),
  stub({ id: "virustotal", name: "VirusTotal domain / hash reputation", family: "VirusTotal", tier: "P2", category: "cyber", description: "Defensive reputation reports for public domains and user-provided file hashes. Public API needs an account key (4 requests/min, 500/day) and restricts commercial use.", docsUrl: "https://docs.virustotal.com/reference/public-vs-premium-api", access: "free-key", credentialNames: ["VIRUSTOTAL_API_KEY"], reviewState: "needs-review", cannot: "Not Connected: link-only until the owner adds a key and confirms intended use. Never uploads files or triggers scans. Absent reputation is never shown as safe.", approvedUse: "Existing-report lookup for public domains and hashes." }),
  stub({ id: "noaa-coops", name: "NOAA CO-OPS tides and water levels", family: "NOAA", tier: "P1", category: "weather", description: "Observed and predicted water levels at public coastal stations.", docsUrl: "https://api.tidesandcurrents.noaa.gov/api/prod/", access: "open", reviewState: "needs-review", cannot: "Adapter not shipped in this build: station selection for the owner's region still needs review.", approvedUse: "Public coastal conditions." }),
  stub({ id: "fl511", name: "FL511 Florida traveler information", family: "FDOT", tier: "reference", category: "reference", description: "Official Florida road conditions and traveler information.", docsUrl: "https://fl511.com/", access: "none", reviewState: "reference-only", cannot: "Link-only. No documented redistribution API was verified; cameras are never scraped, recorded or aggregated.", approvedUse: "Open the official site." }),
  stub({ id: "worldcam", name: "WorldCam.io", family: "Unverified", tier: "P2", category: "licensed", description: "Camera aggregation site seen in a reference screenshot. Ownership, rights and API terms are unverified.", docsUrl: null, access: "none", reviewState: "unsupported", cannot: "Blocked: unverified provider and camera aggregation. Not contacted, embedded or ingested.", approvedUse: "—" }),
  stub({ id: "searxng", name: "Self-hosted SearXNG (optional web search)", family: "SearXNG", tier: "P1", category: "reference", description: "Optional self-hosted metasearch with owner-approved engines only.", docsUrl: "https://docs.searxng.org/dev/search_api", access: "none", reviewState: "needs-review", cannot: "Not configured. 'Open external search' opens your own browser instead.", approvedUse: "Owner-configured engines only." }),
];

/** Synthetic Harbor County scenario sources (demo workspace only). */
const FIXTURE_SOURCES: SourceManifest[] = [
  ["fx-weather-office", "Harbor Coastal Weather Office (fictional)", "Harbor Weather Office", "weather", "Fictional NWS-like advisory issuer."],
  ["fx-transport", "Harbor County Transport Office (fictional)", "Harbor Transport Office", "advisory", "Fictional official road closure notices."],
  ["fx-harbor-ledger", "The Harbor Ledger (fictional newspaper)", "Harbor Ledger", "news", "Fictional publisher; originates syndicated story."],
  ["fx-coastline-wire", "Coastline Wire (fictional syndicator)", "Harbor Ledger", "news", "Fictional syndicator; republishes Harbor Ledger copy (same source family)."],
  ["fx-bayside-courier", "Bayside Courier (fictional newspaper)", "Bayside Courier", "news", "Fictional independent local publisher."],
  ["fx-community", "Harbor community board (fictional)", "Community board", "community", "Fictional public community topic posts (leads)."],
  ["fx-emergency-mgmt", "Harbor County Emergency Management (fictional)", "Harbor Emergency Mgmt", "advisory", "Fictional county-level notices."],
  ["fx-parks", "Harbor Parks Department (fictional)", "Harbor Parks", "advisory", "Fictional date-only statements."],
  ["fx-registry", "Harbor County Training Registry (fictional)", "Harbor Training Registry", "advisory", "Fictional permits, licences and incident reports for structured record and name search practice. Every person and business is invented."],
  ["fx-harbor-radio", "Harbor Radio newsroom (fictional, outage fixture)", "Harbor Radio", "news", "Fictional source that is unreachable in the scenario, to exercise outage handling."],
].map(([id, name, family, category, description]) => ({
  id: id!,
  name: name!,
  family: family!,
  tier: "fixture" as const,
  category: (category === "weather" ? "weather" : category === "news" ? "news" : category === "community" ? "community" : "advisory") as SourceManifest["category"],
  description: description!,
  docsUrl: null,
  termsUrl: null,
  hosts: [],
  access: "fixture" as const,
  credentialNames: [],
  approvedUse: "Training scenario only.",
  reviewState: "reviewed" as const,
  reviewedAt: "2026-12-21",
  probeResult: "Local fixture (no network).",
  cadenceSec: 0,
  staleAfterSec: 365 * 86400,
  rateLimit: "n/a",
  rights: FIXTURE_RIGHTS,
  capabilities: { keywordSearch: "local-filter" as const, dateFilter: "local-filter" as const, geographic: "point" as const, history: "Scenario window", language: "en" },
  cannot: "Real-world information — this is fictional training data.",
  modes: ["demo"] as const,
  runnable: true,
}));

export const REGISTRY: SourceManifest[] = [...FIXTURE_SOURCES, ...LIVE_ADAPTERS.map((a) => a.manifest), ...CONDITIONAL];

export function manifest(id: string): SourceManifest | undefined {
  return REGISTRY.find((m) => m.id === id);
}

export function sourcesForMode(mode: "demo" | "public-research"): SourceManifest[] {
  return REGISTRY.filter((m) => (m.modes as readonly string[]).includes(mode));
}
