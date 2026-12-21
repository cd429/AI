import { route } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { refreshAllSources } from "@/modules/jobs/refresh-all";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
/** Run every approved + enabled live source now and report each outcome. */
export const POST = route({ write: true, perm: "manage_sources", rate: { key: "run-all", limit: 3, windowSec: 120 } }, async ({ ctx }) => {
  if (ctx.mode !== "public-research") throw new AppError("forbidden", "Live collection runs only in public research mode.");
  return refreshAllSources("manual");
});
