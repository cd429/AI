import { dbHealth } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Liveness/readiness probe. Reports only up/down, never configuration details. */
export async function GET() {
  const db = await dbHealth().catch(() => false);
  return Response.json({ status: db ? "ok" : "degraded", database: db ? "up" : "down", time: new Date().toISOString() }, { status: db ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
