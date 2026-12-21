import { route } from "@/lib/api";
import { readSession, SESSION_COOKIE } from "@/lib/auth";
import { env } from "@/lib/env";
export const dynamic = "force-dynamic";
export const GET = route({ public: true }, async ({ req }) => {
  const s = await readSession(req.cookies.get(SESSION_COOKIE)?.value);
  return { authenticated: !!s, expiresAt: s?.expires_at ?? null, authRequired: env().AUTH_REQUIRED };
});
