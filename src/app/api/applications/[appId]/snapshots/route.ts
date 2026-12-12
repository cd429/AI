import { NextResponse } from "next/server";
import { requireOrg, can } from "@/lib/authz";
import { getSessionUser } from "@/lib/auth/session";
import { ingestSnapshot, MAX_UPLOAD_BYTES, ScanError } from "@/lib/data/scans";
import { rateLimit } from "@/lib/rate-limit";
import { uuid } from "@/lib/validation";
import { sameOrigin } from "@/lib/http";

// POST multipart/form-data { file: .zip, label?: string, commitRef?: string }
export async function POST(request: Request, ctx: RouteContext<"/api/applications/[appId]/snapshots">) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const org = await requireOrg();
  if (!can(org.role, "scan.run")) return NextResponse.json({ error: "Your role cannot import snapshots." }, { status: 403 });
  if (!user.emailVerified && process.env.REQUIRE_EMAIL_VERIFICATION !== "false") {
    return NextResponse.json({ error: "Verify your email address before importing snapshots." }, { status: 403 });
  }
  const { appId } = await ctx.params;
  if (!uuid.safeParse(appId).success) return NextResponse.json({ error: "Invalid application." }, { status: 400 });
  if (!(await rateLimit(`upload:${user.id}`, 10, 600))) return NextResponse.json({ error: "Too many uploads. Wait a few minutes." }, { status: 429 });

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 64 * 1024) return NextResponse.json({ error: `The upload is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.` }, { status: 413 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected a multipart form upload." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a .zip file to upload." }, { status: 400 });
  if (!/\.zip$/i.test(file.name)) return NextResponse.json({ error: "Only .zip archives are supported." }, { status: 400 });
  if (file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: `The archive is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB. Remove node_modules, build output and large assets.` }, { status: 413 });
  const label = String(form.get("label") ?? "").trim().slice(0, 160) || file.name.replace(/[^\w.\- ]/g, "").slice(0, 120);
  const commitRef = String(form.get("commitRef") ?? "").trim().replace(/[^\w.\-/]/g, "").slice(0, 80) || null;

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await ingestSnapshot(org, { appId, label, commitRef, source: "zip", bytes });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof ScanError) {
      const status = err.code === "quota" ? 402 : err.code === "not_found" ? 404 : 422;
      return NextResponse.json({ error: err.message, code: err.code }, { status });
    }
    console.error("snapshot upload failed", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "The snapshot could not be processed." }, { status: 500 });
  }
}
