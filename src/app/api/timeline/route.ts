import { route, searchParams } from "@/lib/api";
import { EventQuery } from "@/lib/filters";
import { timeline } from "@/modules/events/queries";
export const dynamic = "force-dynamic";
export const GET = route({}, async ({ req, ctx }) => timeline(ctx, searchParams(req, EventQuery)));
