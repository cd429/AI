import { cookies, headers } from "next/headers";
import { AppError } from "./errors";
import { CSRF_COOKIE, SESSION_COOKIE, readSession } from "./auth";
import { env } from "./env";
import { DEMO_USER_ID, DEMO_WS, LIVE_WS } from "@/modules/workspace/constants";
import type { Mode } from "./types";
import { q1 } from "./db";
import type { Role } from "@/modules/governance/permissions";

export const MODE_COOKIE = "meridian_mode";

export interface RequestContext {
  mode: Mode;
  workspaceId: string;
  synthetic: boolean;
  actor: string;
  authenticated: boolean;
  csrfToken: string | null;
  /** Role in this workspace (tenant), from memberships — never from the client. */
  role: Role;
  /** Documented investigative purpose and case reference sent with the request (headers), if any. */
  purpose: string | null;
  caseRef: string | null;
}

function headerText(v: string | null, max: number): string | null {
  if (!v) return null;
  let t: string;
  try { t = decodeURIComponent(v); } catch { t = v; }
  t = t.replace(/[\u0000-\u001f]/g, " ").trim();
  return t.length >= 3 ? t.slice(0, max) : null;
}

async function roleIn(userId: string, workspaceId: string, fallback: Role): Promise<Role> {
  const m = await q1<{ role: Role }>(`SELECT role FROM memberships WHERE user_id = $1 AND workspace_id = $2`, [userId, workspaceId]);
  return m?.role ?? fallback;
}

/**
 * Resolve the caller's workspace from server-side state only (cookie mode + session), never from a
 * client-supplied workspace id. Public-research requires an authenticated owner session.
 */
/** Whether the fictional training workspace can be used at all on this deployment. */
export function trainingAvailable(): boolean {
  const v = env().TRAINING_MODE_ENABLED;
  return v === undefined ? env().APP_MODE !== "public-research" : v === "true" || v === "1";
}

export async function getContext(opts: { requireAuth?: boolean } = {}): Promise<RequestContext> {
  const jar = await cookies();
  const requested = !trainingAvailable() ? "public-research" : jar.get(MODE_COOKIE)?.value === "public-research" ? "public-research" : env().APP_MODE === "public-research" && !jar.get(MODE_COOKIE) ? "public-research" : "demo";
  const session = await readSession(jar.get(SESSION_COOKIE)?.value);
  const h = await headers();
  const purpose = headerText(h.get("x-nexavryn-purpose"), 300);
  const caseRef = headerText(h.get("x-nexavryn-case"), 80);
  const authed = !!session && session.role === "owner";
  if (requested === "public-research") {
    if (!authed) throw new AppError("unauthorized", "Public research mode requires the local owner to sign in.");
    const role = await roleIn(session!.user_id, LIVE_WS, "viewer");
    return { mode: "public-research", workspaceId: LIVE_WS, synthetic: false, actor: session!.user_id, authenticated: true, csrfToken: session!.csrf_token, role, purpose, caseRef };
  }
  if ((opts.requireAuth || env().AUTH_REQUIRED) && !authed) throw new AppError("unauthorized", "Sign in required.");
  const role = authed ? await roleIn(session!.user_id, DEMO_WS, "demo") : "demo";
  return { mode: "demo", workspaceId: DEMO_WS, synthetic: true, actor: authed ? session!.user_id : DEMO_USER_ID, authenticated: authed, csrfToken: session?.csrf_token ?? jar.get(CSRF_COOKIE)?.value ?? null, role, purpose, caseRef };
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
