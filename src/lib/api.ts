import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { AppError, type ErrorEnvelope } from "./errors";
import { newId } from "./ids";
import { getContext, type RequestContext } from "./context";
import { CSRF_COOKIE } from "./auth";
import { env } from "./env";
import { rateLimit } from "./rate-limit";
import { requestStore } from "./request-store";
import type { Perm } from "@/modules/governance/permissions";
import { requirePerm } from "@/modules/governance/guard";

type Handler<P> = (args: { req: NextRequest; ctx: RequestContext; params: P; requestId: string }) => Promise<unknown>;

export interface RouteOpts {
  write?: boolean;
  public?: boolean; // no workspace context needed
  requireAuth?: boolean;
  maxBodyBytes?: number;
  rate?: { key: string; limit: number; windowSec: number };
  /** Permission required for this route (role-based, per workspace). */
  perm?: Perm;
}

export { requirePerm };

function errorResponse(e: unknown, requestId: string) {
  const err =
    e instanceof AppError
      ? e
      : e instanceof z.ZodError
        ? new AppError("validation_failed", "Request did not match the expected schema.", {
            fields: Object.fromEntries(e.issues.slice(0, 10).map((i) => [i.path.join(".") || "_", i.message.slice(0, 120)])),
          })
        : new AppError("internal", "Something went wrong on the local server.", { retryable: true });
  if (!(e instanceof AppError) && !(e instanceof z.ZodError)) {
    // Log only the message class, never request bodies or secrets.
    console.error(`[api] ${requestId} internal error: ${(e as Error)?.name ?? "Error"}: ${String((e as Error)?.message ?? "").slice(0, 200)}`);
  }
  const body: ErrorEnvelope = { error: { code: err.code, message: err.message, retryable: !!err.opts.retryable, requestId, ...(err.opts.fields ? { fields: err.opts.fields } : {}) } };
  return NextResponse.json(body, { status: err.status, headers: { "x-request-id": requestId, "cache-control": "no-store" } });
}

export async function checkWrite(req: NextRequest, ctx: RequestContext | null) {
  // Origin must match the app (CSRF defense #1)
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  const allowed = new Set([new URL(env().APP_BASE_URL).origin, host ? `http://${host}` : "", host ? `https://${host}` : ""]);
  if (!origin || !allowed.has(origin)) throw new AppError("forbidden", "Cross-origin write rejected.");
  // Double-submit token (CSRF defense #2)
  const sent = req.headers.get("x-meridian-csrf");
  const jar = await cookies();
  const expected = ctx?.authenticated ? ctx.csrfToken : jar.get(CSRF_COOKIE)?.value;
  if (!sent || !expected || sent !== expected) throw new AppError("forbidden", "Missing or invalid CSRF token. Reload the page and try again.");
  const ct = req.headers.get("content-type") ?? "";
  if (req.method !== "DELETE" && !ct.startsWith("application/json") && !ct.startsWith("multipart/form-data")) throw new AppError("unsupported_media", "Use application/json.");
}

export function route<P = Record<string, string>>(opts: RouteOpts, handler: Handler<P>) {
  return async (req: NextRequest, segment: { params: Promise<P> }) => {
    const requestId = newId("req");
    try {
      const len = Number(req.headers.get("content-length") ?? "0");
      if (len > (opts.maxBodyBytes ?? 256_000)) throw new AppError("payload_too_large", "Request body too large.");
      const ctx = opts.public ? (null as unknown as RequestContext) : await getContext({ requireAuth: opts.requireAuth ?? false });
      if (opts.write) await checkWrite(req, opts.public ? null : ctx);
      if (opts.rate) {
        const ok = rateLimit(`${opts.rate.key}:${ctx?.workspaceId ?? "public"}`, opts.rate.limit, opts.rate.windowSec);
        if (!ok) throw new AppError("rate_limited", "Too many requests; wait a moment.", { retryable: true });
      }
      if (opts.perm && ctx) requirePerm(ctx, opts.perm);
      const params = segment?.params ? await segment.params : ({} as P);
      const facts = { role: ctx?.role ?? null, purpose: ctx?.purpose ?? null, caseRef: ctx?.caseRef ?? null };
      const out = await requestStore.run(facts, () => handler({ req, ctx, params, requestId }));
      if (out instanceof Response) {
        out.headers.set("x-request-id", requestId);
        return out;
      }
      return NextResponse.json(out ?? { ok: true }, { headers: { "x-request-id": requestId, "cache-control": "no-store" } });
    } catch (e) {
      return errorResponse(e, requestId);
    }
  };
}

export async function body<T extends z.ZodType>(req: NextRequest, schema: T, maxBytes = 256_000): Promise<z.infer<T>> {
  const text = await req.text();
  if (text.length > maxBytes) throw new AppError("payload_too_large", "Request body too large.");
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new AppError("bad_request", "Body is not valid JSON.");
  }
  return schema.parse(json);
}

export function searchParams<T extends z.ZodType>(req: NextRequest, schema: T): z.infer<T> {
  const obj: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((v, k) => {
    obj[k] = v;
  });
  return schema.parse(obj);
}
