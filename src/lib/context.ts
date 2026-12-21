import { cookies, headers } from "next/headers";
import { AppError } from "./errors";
import { CSRF_COOKIE, SESSION_COOKIE, readSession } from "./auth";
import { env } from "./env";
import { DEMO_USER_ID, DEMO_WS, LIVE_WS } from "@/modules/workspace/constants";
import type { Mode } from "./types";

export const MODE_COOKIE = "meridian_mode";

export interface RequestContext {
  mode: Mode;
  workspaceId: string;
  synthetic: boolean;
  actor: string;
  authenticated: boolean;
  csrfToken: string | null;
}

/**
 * Resolve the caller's workspace from server-side state only (cookie mode + session), never from a
 * client-supplied workspace id. Public-research requires an authenticated owner session.
 */
export async function getContext(opts: { requireAuth?: boolean } = {}): Promise<RequestContext> {
  const jar = await cookies();
  const requested = jar.get(MODE_COOKIE)?.value === "public-research" ? "public-research" : env().APP_MODE === "public-research" && !jar.get(MODE_COOKIE) ? "public-research" : "demo";
  const session = await readSession(jar.get(SESSION_COOKIE)?.value);
  const authed = !!session && session.role === "owner";
  if (requested === "public-research") {
    if (!authed) throw new AppError("unauthorized", "Public research mode requires the local owner to sign in.");
    return { mode: "public-research", workspaceId: LIVE_WS, synthetic: false, actor: session!.user_id, authenticated: true, csrfToken: session!.csrf_token };
  }
  if ((opts.requireAuth || env().AUTH_REQUIRED) && !authed) throw new AppError("unauthorized", "Sign in required.");
  return { mode: "demo", workspaceId: DEMO_WS, synthetic: true, actor: authed ? session!.user_id : DEMO_USER_ID, authenticated: authed, csrfToken: session?.csrf_token ?? jar.get(CSRF_COOKIE)?.value ?? null };
}

/** Context for server components: never throws for auth; returns null when sign-in is needed. */
export async function getPageContext(): Promise<RequestContext | null> {
  try {
    return await getContext();
  } catch {
    return null;
  }
}

export async function requestOrigin(): Promise<string | null> {
  const h = await headers();
  return h.get("origin");
}
