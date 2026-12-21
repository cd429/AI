import { route } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { runSource } from "@/modules/sources/runner";
import { manifest } from "@/modules/sources/registry";
export const dynamic = "force-dynamic";
export const POST = route<{ id: string }>({ write: true, perm: "manage_sources", rate: { key: "run", limit: 10, windowSec: 60 } }, async ({ ctx, params }) => {
  const m = manifest(params.id);
  if (!m || m.tier === "fixture") throw new AppError("not_found", "Not a live source.");
  if (ctx.mode !== "public-research") throw new AppError("forbidden", "Live collection runs only in public research mode.");
  return runSource(m.id, { trigger: "manual" });
});
