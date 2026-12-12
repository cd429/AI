import "server-only";
import type { Tx } from "../db";
import { randomToken, sha256 } from "./crypto";

export type TokenKind = "verify_email" | "reset_password";
const TTL: Record<TokenKind, number> = { verify_email: 48 * 3600_000, reset_password: 3600_000 };

export async function issueToken(tx: Tx, userId: string, kind: TokenKind): Promise<string> {
  const token = randomToken();
  await tx.query("update auth_tokens set used_at = now() where user_id = $1 and kind = $2 and used_at is null", [userId, kind]);
  await tx.query("insert into auth_tokens (user_id, kind, token_hash, expires_at) values ($1,$2,$3,$4)", [userId, kind, sha256(token), new Date(Date.now() + TTL[kind])]);
  return token;
}

/** Consumes a token atomically. Returns the user id, or null when invalid, expired or already used. */
export async function consumeToken(tx: Tx, token: string, kind: TokenKind): Promise<string | null> {
  if (!token || token.length > 100) return null;
  const { rows } = await tx.query(
    "update auth_tokens set used_at = now() where token_hash = $1 and kind = $2 and used_at is null and expires_at > now() returning user_id",
    [sha256(token), kind],
  );
  return rows[0]?.user_id ?? null;
}
