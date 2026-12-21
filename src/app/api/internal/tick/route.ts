import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { tick } from "@/modules/jobs/tick";
import { refreshAllSources } from "@/modules/jobs/refresh-all";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
/** Hosted replacement for the long-running worker: Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET`. */
export async function GET(req: NextRequest) {
  const secret = env().CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret ?? ""}`;
  if (!secret || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) {
    return NextResponse.json({ error: { code: "unauthorized", message: "Cron secret required.", retryable: false, requestId: "cron" } }, { status: 401 });
  }
  const pulled = await refreshAllSources("schedule", 12_000);
  const processed = await tick(5, 10_000);
  return NextResponse.json({ ok: true, processed, pulled: pulled.sources.length }, { headers: { "cache-control": "no-store" } });
}
