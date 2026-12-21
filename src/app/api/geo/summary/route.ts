import { route, searchParams } from "@/lib/api";
import { EventQuery } from "@/lib/filters";
import { geoSummary } from "@/modules/events/queries";
export const dynamic = "force-dynamic";
export const GET = route({}, async ({ req, ctx }) => geoSummary(ctx, searchParams(req, EventQuery)));
