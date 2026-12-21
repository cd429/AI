import { z } from "zod";

export const MODES = ["demo", "public-research"] as const;
export type Mode = (typeof MODES)[number];

export const SourceType = z.enum(["official", "publisher", "community", "reference", "authorized-document", "analyst-note"]);
export const TimePrecision = z.enum(["exact", "approximate", "date", "published-only", "unknown"]);
export const LocationType = z.enum(["exact-site", "approximate", "affected-area", "admin-area", "country", "mentioned", "unlocated"]);
export const EvidenceState = z.enum(["reported", "corroborated", "disputed", "corrected", "retracted", "unverified"]);

const finiteLon = z.number().finite().min(-180).max(180);
const finiteLat = z.number().finite().min(-90).max(90);
const Position = z.tuple([finiteLon, finiteLat]).or(z.tuple([finiteLon, finiteLat, z.number().finite()]));

export const Geometry = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Point"), coordinates: Position }),
  z.object({ type: z.literal("Polygon"), coordinates: z.array(z.array(Position).min(4)).min(1) }),
  z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(z.array(Position).min(4)).min(1)).min(1) }),
  z.object({ type: z.literal("LineString"), coordinates: z.array(Position).min(2) }),
]);
export type Geometry = z.infer<typeof Geometry>;

const isoOrNull = z.string().datetime({ offset: true }).nullable();

/** Normalized candidate produced by every adapter before persistence. */
export const Candidate = z
  .object({
    externalId: z.string().min(1).max(300),
    canonicalUrl: z.string().url().max(2000).nullable(),
    publisher: z.string().min(1).max(200),
    sourceType: SourceType,
    category: z.string().min(1).max(60),
    title: z.string().min(1).max(500),
    excerpt: z.string().max(2000).nullable(),
    language: z.string().min(2).max(12).default("en"),
    publishedAt: isoOrNull,
    sourceUpdatedAt: isoOrNull,
    occurredStart: isoOrNull,
    occurredEnd: isoOrNull,
    occurredPrecision: TimePrecision,
    sourceTimezone: z.string().max(60).nullable().default(null),
    originalTimeText: z.string().max(200).nullable().default(null),
    locationType: LocationType,
    locationLabel: z.string().max(300).nullable(),
    locationSupport: z.string().max(300).nullable().default(null),
    precisionM: z.number().int().positive().nullable().default(null),
    geometry: Geometry.nullable(),
    evidenceState: EvidenceState,
    severity: z.string().max(40).default("unassessed"),
    severityBasis: z.string().max(200).nullable().default(null),
    syndicationGroup: z.string().max(200).nullable().default(null),
    rawMeta: z.record(z.string(), z.unknown()).default({}),
  })
  .superRefine((c, ctx) => {
    if (c.locationType === "unlocated" && c.geometry) ctx.addIssue({ code: "custom", message: "unlocated record cannot carry geometry" });
    if (c.locationType !== "unlocated" && c.locationType !== "mentioned" && c.locationType !== "country" && c.locationType !== "admin-area" && !c.geometry)
      ctx.addIssue({ code: "custom", message: `${c.locationType} requires geometry` });
    if (c.occurredPrecision === "unknown" && (c.occurredStart || c.occurredEnd)) ctx.addIssue({ code: "custom", message: "unknown time cannot carry occurrence" });
    if (c.occurredStart && c.occurredEnd && c.occurredEnd < c.occurredStart) ctx.addIssue({ code: "custom", message: "occurrence end precedes start" });
  });
export type Candidate = z.infer<typeof Candidate>;

export interface RecordRow {
  id: string;
  workspace_id: string;
  source_id: string;
  external_id: string;
  canonical_url: string | null;
  publisher: string;
  source_type: z.infer<typeof SourceType>;
  syndication_group: string | null;
  original_record_id: string | null;
  title: string;
  excerpt: string | null;
  language: string;
  category: string;
  published_at: string | null;
  source_updated_at: string | null;
  first_retrieved_at: string;
  last_seen_at: string;
  occurred_start: string | null;
  occurred_end: string | null;
  occurred_precision: z.infer<typeof TimePrecision>;
  source_timezone: string | null;
  location_type: z.infer<typeof LocationType>;
  location_label: string | null;
  location_support: string | null;
  precision_m: number | null;
  geometry: Geometry | null;
  evidence_state: z.infer<typeof EvidenceState>;
  record_status: "current" | "superseded" | "retracted" | "withdrawn";
  corrects_record_id: string | null;
  severity: string;
  severity_basis: string | null;
  current_version: number;
  rights: Record<string, unknown>;
  synthetic: boolean;
}
