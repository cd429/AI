// Shared types for the NEXAVRYN engines (NX Blueprint, Graph, Delta, Risk,
// Context, Continuity, Cost). Everything here is plain data so it can be stored
// as JSON in repository_snapshots.blueprint and rendered on the server or client.

export const BLUEPRINT_SCHEMA_VERSION = 1;

export type FindingCategory =
  | "framework"
  | "language"
  | "runtime"
  | "hosting"
  | "database"
  | "orm"
  | "auth"
  | "payments"
  | "email"
  | "ai_provider"
  | "external_api"
  | "storage"
  | "analytics"
  | "monitoring"
  | "background_jobs"
  | "testing"
  | "ci_cd"
  | "ui"
  | "cache"
  | "validation";

/** How strongly the repository supports the finding. */
export type Confidence = "high" | "medium" | "low";

/**
 * Evidence classification.
 * confirmed  = the repository declares or configures it (e.g. a dependency in package.json).
 * inferred   = reasoned from indirect evidence (e.g. Next.js app + @vercel/analytics => likely Vercel).
 * Repository evidence never proves that a service is deployed or operational.
 * user_confirmed / unverified / unknown are applied by people, not by detectors.
 */
export type EvidenceClass = "confirmed" | "inferred" | "user_confirmed" | "unverified" | "unknown";

export type DetectionMethod =
  | "manifest_dependency"
  | "config_file"
  | "file_presence"
  | "source_pattern"
  | "schema_parse"
  | "file_extension";

export interface Evidence {
  path: string;
  /** Short excerpt with secrets removed. Never more than ~200 characters. */
  excerpt?: string;
  line?: number;
}

export interface TechnologyFinding {
  /** Stable identifier inside a snapshot, e.g. "tech:stripe". Stable across snapshots. */
  key: string;
  technology: string;
  name: string;
  category: FindingCategory;
  vendor?: string;
  description?: string;
  docsUrl?: string;
  method: DetectionMethod;
  confidence: Confidence;
  classification: EvidenceClass;
  evidence: Evidence[];
  detector: string;
  detectorVersion: string;
}

export interface DependencyRecord {
  name: string;
  declaredRange: string;
  installedVersion?: string;
  kind: "production" | "development" | "peer" | "optional";
  direct: true;
  license?: string;
  registry: "npm";
  manifestPath: string;
}

export interface EnvVarRecord {
  name: string;
  /** Files that document the variable (e.g. .env.example). Values are never stored. */
  documentedIn: string[];
  /** Source files that read it. */
  referencedIn: string[];
  /** Public to the browser (NEXT_PUBLIC_, VITE_ …). */
  isPublic: boolean;
  /** Name suggests a secret (KEY, SECRET, TOKEN, PASSWORD…). */
  looksSecret: boolean;
  /** Set automatically by the runtime or hosting platform (NODE_ENV, VERCEL_URL…). */
  platformProvided: boolean;
}

export interface DbColumn {
  name: string;
  type: string;
}

export interface DbTable {
  name: string;
  schema?: string;
  columns: DbColumn[];
  source: "sql_migration" | "prisma" | "drizzle";
  path: string;
  /** Hash of the normalised definition, used by NX Delta to spot changed tables. */
  fingerprint: string;
  references: string[];
}

export interface RouteRecord {
  path: string;
  methods: string[];
  file: string;
  kind: "api" | "page" | "server_action";
  router: "app" | "pages";
}

export interface WorkflowRecord {
  path: string;
  name: string;
  triggers: string[];
  actions: string[];
  mentionsDeploy: boolean;
}

export interface DocRecord {
  path: string;
  kind: "readme" | "claude" | "agents" | "architecture" | "deployment" | "security" | "contributing" | "changelog" | "other";
  headings: string[];
  fingerprint: string;
  mentions: { deployment: boolean; recovery: boolean; backup: boolean; environment: boolean };
}

export interface ConfigFileRecord {
  path: string;
  kind: string;
  fingerprint: string;
  notes: string[];
}

export interface ManifestEntry {
  path: string;
  size: number;
  sha256: string;
}

export interface BlueprintWarning {
  code: string;
  message: string;
  path?: string;
}

export interface Blueprint {
  schemaVersion: number;
  engine: { name: "NX Blueprint"; version: string; detectors: Record<string, string> };
  generatedAt: string;
  archive: {
    sha256: string;
    rootName: string | null;
    fileCount: number;
    analyzedFileCount: number;
    totalBytes: number;
  };
  summary: string;
  packageManager: string | null;
  lockfiles: string[];
  languages: { name: string; files: number }[];
  technologies: TechnologyFinding[];
  dependencies: DependencyRecord[];
  envVars: EnvVarRecord[];
  database: { tables: DbTable[]; migrationFiles: string[] };
  routes: RouteRecord[];
  workflows: WorkflowRecord[];
  docs: DocRecord[];
  configFiles: ConfigFileRecord[];
  scripts: { name: string; command: string; manifestPath: string }[];
  topDirectories: { name: string; files: number }[];
  excludedSensitiveFiles: string[];
  warnings: BlueprintWarning[];
  files: ManifestEntry[];
}

export type Severity = "informational" | "low" | "moderate" | "high" | "critical";

export const SEVERITY_ORDER: Severity[] = ["informational", "low", "moderate", "high", "critical"];
