import type { Candidate } from "@/lib/types";
import type { SafeFetchOptions } from "@/lib/safe-http";

export type Tier = "P0" | "P1" | "P2" | "reference" | "fixture";
export type AccessType = "open" | "free-key" | "approval" | "licensed" | "none" | "fixture";

export interface SourceRights {
  /** Retain fetched metadata in local DB. */
  cache: boolean;
  /** Store and display a short excerpt (vs metadata/link only). */
  excerpt: boolean;
  /** Include in exported reports. */
  export: boolean;
  /** Process with a local model. */
  modelProcessing: boolean;
  embedding: boolean;
  translation: boolean;
  attribution: string;
  basis: string; // where the rights determination came from
}

export interface SourceManifest {
  id: string;
  name: string;
  family: string; // independent provider family (used for independence counts)
  tier: Tier;
  category: "hazard" | "weather" | "advisory" | "health" | "cyber" | "news" | "community" | "reference" | "space-weather" | "imagery" | "licensed" | "fixture" | "government" | "registry" | "directory" | "academic" | "court";
  description: string;
  docsUrl: string | null;
  termsUrl: string | null;
  hosts: readonly string[];
  access: AccessType;
  credentialNames: readonly string[];
  approvedUse: string;
  reviewState: "reviewed" | "needs-review" | "unsupported" | "reference-only";
  reviewedAt: string; // YYYY-MM-DD docs check
  probeResult: string; // what actually happened at build-time probe
  cadenceSec: number;
  staleAfterSec: number;
  rateLimit: string;
  rights: SourceRights;
  capabilities: {
    keywordSearch: "native" | "local-filter" | "none";
    dateFilter: "native" | "local-filter" | "none";
    geographic: "point" | "area" | "country" | "none";
    history: string;
    language: string;
  };
  cannot: string;
  modes: readonly ("demo" | "public-research")[];
  runnable: boolean; // has a working adapter in this build
  /** Integration class shown on the Data Sources page. */
  integration?: "government-open-data" | "official-rest" | "commercial-licensed" | "agency-rms" | "external-portal" | "agency-dataset" | "community" | "publisher" | "fixture";
  /** Cost per search as documented by the provider. */
  costPerSearch?: string;
}

export interface NormalizeResult {
  candidates: Candidate[];
  quarantined: { reason: string; sample: string }[];
  newestUpstreamAt: string | null;
}

export interface SourceAdapter {
  manifest: SourceManifest;
  request(ctx: AdapterContext): { url: string; fetch: Omit<SafeFetchOptions, "allowedHosts"> };
  normalize(body: string, ctx: AdapterContext): NormalizeResult;
}

export interface AdapterContext {
  now: Date;
  contact?: string | undefined;
  credentials: Record<string, string | undefined>;
  query?: { terms: string[]; since?: string; until?: string } | undefined;
}
