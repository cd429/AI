import { randomBytes, scrypt as _scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { q, q1 } from "./db";
import { sha256 } from "./ids";
import { OWNER_ID } from "@/modules/workspace/constants";

const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const SESSION_COOKIE = "meridian_session";
export const CSRF_COOKIE = "meridian_csrf";
export const SESSION_TTL_HOURS = 12;

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 32, PARAMS);
  return `scrypt$${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, saltB64, keyB64] = stored.split("$");
  if (alg !== "scrypt" || !saltB64 || !keyB64) return false;
  const key = await scrypt(pw, Buffer.from(saltB64, "base64"), 32, { N: Number(n), r: Number(r), p: Number(p), maxmem: PARAMS.maxmem });
  const expected = Buffer.from(keyB64, "base64");
  return expected.length === key.length && timingSafeEqual(expected, key);
}

export function validatePasswordPolicy(pw: string): string | null {
  if (pw.length < 12) return "Use at least 12 characters.";
  if (pw.length > 200) return "Use at most 200 characters.";
  if (/^(.)\1+$/.test(pw)) return "Avoid a single repeated character.";
  return null;
}

export async function ownerHasPassword(): Promise<boolean> {
  const r = await q1<{ password_hash: string | null }>(`SELECT password_hash FROM users WHERE id = $1`, [OWNER_ID]);
  return !!r?.password_hash;
}

export async function createSession(userId: string): Promise<{ token: string; csrf: string; expires: Date }> {
  const token = randomBytes(32).toString("base64url");
  const csrf = randomBytes(24).toString("base64url");
  const expires = new Date(Date.now() + SESSION_TTL_HOURS * 3600_000);
  await q(`INSERT INTO sessions (id, user_id, csrf_token, expires_at) VALUES ($1,$2,$3,$4)`, [sha256(token), userId, csrf, expires.toISOString()]);
  await q(`DELETE FROM sessions WHERE expires_at < now()`);
  return { token, csrf, expires };
}

export async function readSession(token: string | undefined | null) {
  if (!token || token.length > 200) return null;
  return q1<{ user_id: string; csrf_token: string; expires_at: string; role: string }>(
    `SELECT s.user_id, s.csrf_token, s.expires_at, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = $1 AND s.expires_at > now()`,
    [sha256(token)],
  );
}

export async function destroySession(token: string | undefined | null) {
  if (token) await q(`DELETE FROM sessions WHERE id = $1`, [sha256(token)]);
}
