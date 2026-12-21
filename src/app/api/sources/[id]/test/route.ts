import { route } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { runSource } from "@/modules/sources/runner";
import { manifest } from "@/modules/sources/registry";
export const dynamic = "force-dynamic";
/** Safe bounded probe: fetch + normalize only, nothing stored. Requires approval and the global collection switch. */
export const POST = route<{ id: string }>({ write: true, perm: "manage_sources", rate: { key: "probe", limit: 10, windowSec: 60 } }, async ({ ctx, params }) => {
  const m = manifest(params.id);
  if (!m) throw new AppError("not_found", "Unknown source.");
  if (m.tier === "fixture") return { status: "complete", message: "Fixture source — no network involved.", fetched: 0 };
  if (ctx.mode !== "public-research") throw new AppError("forbidden", "Live probes run only in public research mode.");
  return runSource(m.id, { trigger: "test", dryRun: true });
});
