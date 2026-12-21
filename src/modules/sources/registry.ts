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
  attribution: "MERIDIAN synthetic training fixture (fictional)",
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
  stub({ id: "wikipedia", name: "Wikipedia / Wikimedia REST", family: "Wikimedia", tier: "P1", category: "reference", description: "General encyclopedic context with revision links.", docsUrl: "https://www.mediawiki.org/wiki/API:Main_page", access: "open", reviewState: "needs-review", cannot: "Host not reachable from build sandbox; use 'Open external search' instead.", approvedUse: "Background reference (labeled as such)." }),
  stub({ id: "mastodon", name: "Mastodon (per-instance public tag timeline)", family: "Mastodon", tier: "P1", category: "community", description: "Public hashtag timelines from an owner-chosen instance. Posts are leads, not evidence.", docsUrl: "https://docs.joinmastodon.org/methods/timelines/", access: "open", reviewState: "needs-review", cannot: "No universal Fediverse search; instance policy review required; adapter intentionally not enabled in this build.", approvedUse: "Public topic discovery only." }),
  stub({ id: "bluesky", name: "Bluesky public AppView search", family: "Bluesky", tier: "P1", category: "community", description: "Public topic search. Build probe of searchPosts returned HTTP 403.", docsUrl: "https://docs.bsky.app/docs/advanced-guides/api-directory", access: "approval", reviewState: "needs-review", cannot: "Unauthenticated search returned 403 at build time; requires account session — not configured.", approvedUse: "Public topic discovery only." }),
  stub({ id: "youtube", name: "YouTube Data API", family: "Google", tier: "P1", category: "community", description: "Metadata/topic search and links; no downloading or transcription.", docsUrl: "https://developers.google.com/youtube/data/getting-started", access: "free-key", credentialNames: ["YOUTUBE_API_KEY"], reviewState: "needs-review", cannot: "Requires API key + quota; not configured.", approvedUse: "Public topic metadata." }),
  stub({ id: "x-api", name: "X API recent search", family: "X Corp", tier: "P2", category: "community", description: "Paid developer entitlement required.", docsUrl: "https://docs.x.com/x-api/posts/search/introduction", access: "licensed", credentialNames: ["X_API_BEARER_TOKEN"], reviewState: "needs-review", cannot: "Requires paid entitlement and policy approval. Disabled.", approvedUse: "Public institutional statements only." }),
  stub({ id: "reddit", name: "Reddit Data API", family: "Reddit", tier: "P2", category: "community", description: "Developer access approval required under Responsible Builder Policy.", docsUrl: "https://redditinc.com/policies/data-api-terms", access: "approval", reviewState: "needs-review", cannot: "Not approved for this use. Disabled.", approvedUse: "Public topic discussion only." }),
  stub({ id: "meta-content-library", name: "Meta Content Library", family: "Meta", tier: "P2", category: "community", description: "Eligibility-limited research product in approved environments.", docsUrl: "https://developers.facebook.com/documentation/meta-content-library/get-access", access: "approval", reviewState: "unsupported", cannot: "Unsupported for this personal project; there is no general public Facebook/Instagram search API.", approvedUse: "—" }),
  stub({ id: "tiktok", name: "TikTok Research API", family: "TikTok", tier: "P2", category: "community", description: "Research approval required.", docsUrl: "https://developers.tiktok.com/", access: "approval", reviewState: "unsupported", cannot: "Unsupported for this project.", approvedUse: "—" }),
  stub({ id: "telegram", name: "Telegram / messaging platforms", family: "Telegram", tier: "P2", category: "community", description: "Private chats/groups are never acquired.", docsUrl: null, access: "none", reviewState: "unsupported", cannot: "Unsupported: no bulk channel harvesting or private content.", approvedUse: "—" }),
  stub({ id: "acled", name: "ACLED conflict data", family: "ACLED", tier: "P2", category: "licensed", description: "Authenticated access with usage terms.", docsUrl: "https://acleddata.com/api-documentation/getting-started", access: "licensed", reviewState: "needs-review", cannot: "Requires account and terms acceptance. Disabled.", approvedUse: "Historical aggregate context." }),
  stub({ id: "licensed-intel", name: "Licensed intelligence feeds (Dataminr, Factal, Seerist, …)", family: "Commercial", tier: "P2", category: "licensed", description: "Commercial products; no customer API is assumed.", docsUrl: null, access: "licensed", reviewState: "unsupported", cannot: "Requires contract and intended-use review. Disabled.", approvedUse: "—" }),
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
