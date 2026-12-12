import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { withSystem } from "../db";
import { randomToken, sha256 } from "./crypto";

export const SESSION_COOKIE = "nx_session";
const SESSION_DAYS = 30;

export interface SessionUser {
  id: string;
  email: string;
  displayName: string | null;
  emailVerified: boolean;
  isPlatformAdmin: boolean;
  sessionId: string;
}

async function clientInfo() {
  const h = await headers();
  return {
    ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 64) || null,
    userAgent: (h.get("user-agent") ?? "").slice(0, 300) || null,
  };
}

export async function createSession(userId: string) {
  const token = randomToken();
  const { ip, userAgent } = await clientInfo();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await withSystem((tx) =>
    tx.query("insert into sessions (user_id, token_hash, expires_at, ip, user_agent) values ($1,$2,$3,$4,$5)", [userId, sha256(token), expires, ip, userAgent]),
  );
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await withSystem((tx) => tx.query("delete from sessions where token_hash = $1", [sha256(token)]));
  jar.delete(SESSION_COOKIE);
}

export async function destroyAllSessions(userId: string) {
  await withSystem((tx) => tx.query("delete from sessions where user_id = $1", [userId]));
}

/** Current user for this request (memoised per request). Suspended users are treated as signed out. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const row = await withSystem(async (tx) => {
    const { rows } = await tx.query(
      `select s.id as session_id, s.last_seen_at, u.id, u.email, u.display_name, u.email_verified_at, u.is_platform_admin
         from sessions s join users u on u.id = s.user_id
        where s.token_hash = $1 and s.expires_at > now() and u.suspended_at is null`,
      [sha256(token)],
    );
    const r = rows[0];
    if (r && Date.now() - new Date(r.last_seen_at).getTime() > 3600_000) {
      await tx.query("update sessions set last_seen_at = now() where id = $1", [r.session_id]);
    }
    return r;
  });
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    emailVerified: !!row.email_verified_at,
    isPlatformAdmin: row.is_platform_admin,
    sessionId: row.session_id,
  };
});
