import { NextResponse } from "next/server";
import { z } from "zod";
import { route, body } from "@/lib/api";
import { q, q1 } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { createSession, SESSION_COOKIE, CSRF_COOKIE, SESSION_TTL_HOURS, verifyPassword } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
export const dynamic = "force-dynamic";
const Login = z.object({ username: z.string().trim().min(1).max(80), password: z.string().min(1).max(200) });
export const POST = route({ public: true, write: true, maxBodyBytes: 4096 }, async ({ req }) => {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!rateLimit(`login:${ip}`, 10, 300)) throw new AppError("rate_limited", "Too many sign-in attempts. Wait five minutes.", { retryable: true });
  const { username, password } = await body(req, Login, 4096);
  const u = await q1<{ id: string; password_hash: string | null; locked_until: string | null }>(`SELECT id, password_hash, locked_until FROM users WHERE lower(username) = lower($1) AND role = 'owner'`, [username]);
  const generic = new AppError("unauthorized", "Username or password is incorrect.");
  if (!u || !u.password_hash) {
    await verifyPassword(password, "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=").catch(() => false); // equalize timing
    throw generic;
  }
  if (u.locked_until && new Date(u.locked_until) > new Date()) throw new AppError("rate_limited", "Account temporarily locked after repeated failures. Try again in 15 minutes.");
  if (!(await verifyPassword(password, u.password_hash))) {
    await q(`UPDATE users SET failed_logins = failed_logins + 1, locked_until = CASE WHEN failed_logins + 1 >= 8 THEN now() + interval '15 minutes' ELSE locked_until END WHERE id = $1`, [u.id]);
    await audit({ workspaceId: null, actor: "anonymous", action: "auth.login", targetType: "user", targetId: u.id, result: "failed" });
    throw generic;
  }
  await q(`UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1`, [u.id]);
  const s = await createSession(u.id);
  await audit({ workspaceId: null, actor: u.id, action: "auth.login", targetType: "user", targetId: u.id, result: "ok" });
  const res = NextResponse.json({ ok: true, csrf: s.csrf });
  const secure = req.nextUrl.protocol === "https:";
  res.cookies.set(SESSION_COOKIE, s.token, { httpOnly: true, sameSite: "strict", secure, path: "/", maxAge: SESSION_TTL_HOURS * 3600 });
  res.cookies.set(CSRF_COOKIE, s.csrf, { httpOnly: false, sameSite: "strict", secure, path: "/", maxAge: SESSION_TTL_HOURS * 3600 });
  return res;
});
