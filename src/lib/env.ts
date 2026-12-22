import { z } from "zod";

const bool = z
  .string()
  .optional()
  .transform((v) => v === "true" || v === "1");

const schema = z.object({
  APP_MODE: z.enum(["demo", "public-research"]).default("demo"),
  APP_PORT: z.coerce.number().int().min(1024).max(65535).default(4710),
  APP_BASE_URL: z.string().url().default("http://127.0.0.1:4710"),
  DATABASE_URL: z.string().default("postgres://meridian:meridian_local_only@127.0.0.1:54710/meridian"),
  SESSION_SECRET: z.string().optional(),
  DATA_DIR: z.string().default("./data"),
  WORKER_ENABLED: bool,
  EXTERNAL_COLLECTION_ENABLED: bool,
  /** Fictional training workspace. Default: off when APP_MODE=public-research (owner asked for real sources only, 22 Dec). */
  TRAINING_MODE_ENABLED: z.enum(["true", "false", "1", "0"]).optional(),
  SOURCE_HTTP_CONTACT: z.string().max(200).optional(),
  RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(30),
  STORAGE_QUOTA_MB: z.coerce.number().int().min(16).default(512),
  DISPLAY_TIMEZONE: z.string().default("America/New_York"),
  MAP_PROVIDER: z.enum(["local", "openfreemap"]).default("local"),
  MODEL_PROVIDER: z.enum(["deterministic", "local", "anthropic"]).default("deterministic"),
  LOCAL_MODEL_URL: z.string().default("http://127.0.0.1:11434"),
  LOCAL_MODEL_NAME: z.string().optional(),
  LOCAL_MODEL_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(30000),
  CLOUD_MODEL_ENABLED: bool,
  HOSTED_MODEL_DAILY_LIMIT: z.coerce.number().int().min(0).max(1000).default(0),
  FIRMS_MAP_KEY: z.string().optional(),
  YOUTUBE_API_KEY: z.string().optional(),
  X_API_BEARER_TOKEN: z.string().optional(),
  RELIEFWEB_APPNAME: z.string().optional(),
  AUTH_REQUIRED: bool,
  UPLOAD_MAX_BYTES: z.coerce.number().int().min(1024).max(50_000_000).default(5_242_880),
  MAX_SEARCH_RESULTS: z.coerce.number().int().min(10).max(1000).default(200),
  MAX_CONNECTOR_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(3),
  CRON_SECRET: z.string().min(16).optional(),
  MAX_DAILY_QUERIES: z.coerce.number().int().min(1).default(500),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;
export function env(): Env {
  if (cached) return cached;
  const raw: Record<string, string | undefined> = {};
  for (const k of Object.keys(schema.shape)) {
    const v = process.env[k];
    raw[k] = v === "" ? undefined : v;
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    // Never echo values — only the names of invalid keys.
    const keys = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid configuration for: ${keys}. See .env.example.`);
  }
  cached = parsed.data;
  return cached;
}

export function resetEnvCache() {
  cached = null;
}
