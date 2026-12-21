import { route, searchParams } from "@/lib/api";
import { EventQuery } from "@/lib/filters";
import { listEvents, listUngrouped } from "@/modules/events/queries";
export const dynamic = "force-dynamic";
export const GET = route({}, async ({ req, ctx }) => {
  const f = searchParams(req, EventQuery);
  const events = await listEvents(ctx, f);
  const ungrouped = f.cursor ? [] : await listUngrouped(ctx, { since: f.since, until: f.until });
  return { ...events, ungrouped };
});
