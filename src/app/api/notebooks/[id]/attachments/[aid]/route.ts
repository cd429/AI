import { route } from "@/lib/api";
import { readAttachment } from "@/modules/notebooks/service";
export const dynamic = "force-dynamic";
export const GET = route<{ id: string; aid: string }>({}, async ({ ctx, params }) => {
  const a = await readAttachment(ctx, params.id, params.aid);
  return new Response(new Uint8Array(a.bytes), {
    headers: { "content-type": a.mime, "content-disposition": `attachment; filename="${a.filename.replace(/"/g, "")}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "sandbox; default-src 'none'" },
  });
});
