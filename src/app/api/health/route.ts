import { NextResponse } from "next/server";
import { q1 } from "@/lib/db";
export const dynamic = "force-dynamic";
/** Public minimal health: process up + DB reachable. No versions, counts or config. */
export async function GET() {
  let db = "down";
  try {
    await q1("SELECT 1");
    db = "up";
  } catch (e) {
    // Server-side only: error class and code, never the connection string.
    const err = e as { code?: string; message?: string };
    console.error(`health: database unreachable (${err.code ?? "no-code"}): ${String(err.message ?? "").replace(/postgres(ql)?:\/\/[^\s]+/g, "[url]").slice(0, 200)}`);
  }
  return NextResponse.json({ status: db === "up" ? "ok" : "degraded", db }, { status: db === "up" ? 200 : 503, headers: { "cache-control": "no-store" } });
}
