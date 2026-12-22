import { NextResponse } from "next/server";
import { z } from "zod";
import { route, body, checkWrite } from "@/lib/api";
import { readSession, SESSION_COOKIE } from "@/lib/auth";
import { MODE_COOKIE, trainingAvailable } from "@/lib/context";
import { AppError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { cancelJobs } from "@/modules/jobs/queue";
import { DEMO_WS, LIVE_WS } from "@/modules/workspace/constants";
export const dynamic = "force-dynamic";
const M = z.object({ mode: z.enum(["demo", "public-research"]) });
/** Switching mode cancels the other workspace's queued search jobs and resets client selection (client side). */
export const POST = route({ public: true }, async ({ req }) => {
  await checkWrite(req, null).catch(async (e) => {
    const s = await readSession(req.cookies.get(SESSION_COOKIE)?.value);
    if (!s || req.headers.get("x-meridian-csrf") !== s.csrf_token) throw e;
  });
  const { mode } = await body(req, M);
  if (mode === "demo" && !trainingAvailable()) throw new AppError("forbidden", "The fictional training workspace is turned off on this deployment. Only real sources are used.");
  const s = await readSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (mode === "public-research" && (!s || s.role !== "owner")) throw new AppError("unauthorized", "Sign in as the owner to use public research mode.");
  await cancelJobs(mode === "demo" ? LIVE_WS : DEMO_WS, "search-fetch");
  await audit({ workspaceId: mode === "demo" ? DEMO_WS : LIVE_WS, actor: s?.user_id ?? "usr_demo", action: "mode.switch", result: mode, mode });
  const res = NextResponse.json({ ok: true, mode });
  res.cookies.set(MODE_COOKIE, mode, { httpOnly: true, sameSite: "strict", secure: req.nextUrl.protocol === "https:", path: "/" });
  return res;
});
