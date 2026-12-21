import { route } from "@/lib/api";
import { getRun, cancelRun, driveRun } from "@/modules/search/engine";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const GET = route<{ id: string }>({}, async ({ ctx, params }) => {
  const run = await getRun(ctx, params.id);
  // Safety net: if a run is still waiting on live sources after a few seconds (e.g. the post-response task was
  // cut short), lease and run its remaining jobs here. Leases prevent double execution.
  if (run.status === "running" && Date.now() - new Date(run.created_at).getTime() > 6000) {
    const n = await driveRun(params.id, 20_000);
    if (n > 0) return getRun(ctx, params.id);
  }
  return run;
});
export const DELETE = route<{ id: string }>({ write: true }, async ({ ctx, params }) => ({ cancelled: await cancelRun(ctx, params.id) }));
