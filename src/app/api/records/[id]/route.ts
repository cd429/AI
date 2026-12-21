import { route } from "@/lib/api";
import { getRecord } from "@/modules/events/queries";
export const dynamic = "force-dynamic";
export const GET = route<{ id: string }>({}, async ({ ctx, params }) => getRecord(ctx, params.id));
