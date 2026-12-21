import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { destroySession, SESSION_COOKIE } from "@/lib/auth";
import { MODE_COOKIE } from "@/lib/context";
export const dynamic = "force-dynamic";
export const POST = route({ public: true, write: true }, async ({ req }) => {
  await destroySession(req.cookies.get(SESSION_COOKIE)?.value);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  res.cookies.delete(MODE_COOKIE);
  return res;
});
