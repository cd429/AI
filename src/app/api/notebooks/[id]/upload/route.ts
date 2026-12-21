import { route } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { env } from "@/lib/env";
import { uploadAttachment } from "@/modules/notebooks/service";
export const dynamic = "force-dynamic";
export const POST = route<{ id: string }>({ write: true, maxBodyBytes: 60_000_000 }, async ({ req, ctx, params }) => {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > env().UPLOAD_MAX_BYTES + 64_000) throw new AppError("payload_too_large", "File too large.");
  const form = await req.formData();
  const f = form.get("file");
  if (!(f instanceof File)) throw new AppError("validation_failed", "Attach a file.");
  const bytes = Buffer.from(await f.arrayBuffer());
  return uploadAttachment(ctx, params.id, { name: f.name, bytes, declaredType: f.type }, { provenance: String(form.get("provenance") ?? ""), userSuppliedTime: String(form.get("userSuppliedTime") ?? ""), ack: form.get("ack") === "true" });
});
