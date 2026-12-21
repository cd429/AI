import { randomBytes, createHash } from "node:crypto";

const ALPHA = "0123456789abcdefghjkmnpqrstvwxyz";

/** Opaque, URL-safe, non-sequential ID with a type prefix (e.g. "rec_8f3k..."). */
export function newId(prefix: string): string {
  const bytes = randomBytes(12);
  let out = "";
  for (const b of bytes) out += ALPHA[b % 32];
  return `${prefix}_${out}`;
}

/** Deterministic ID for idempotent upserts: same input => same id. */
export function stableId(prefix: string, ...parts: string[]): string {
  const h = createHash("sha256").update(parts.join("\u0000")).digest();
  let out = "";
  for (let i = 0; i < 12; i++) out += ALPHA[h[i]! % 32];
  return `${prefix}_${out}`;
}

export function sha256(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}
