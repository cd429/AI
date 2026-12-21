import { route } from "@/lib/api";
import { listAlerts } from "@/modules/alerts/service";
export const dynamic = "force-dynamic";
export const GET = route({}, async ({ ctx }) => ({ alerts: await listAlerts(ctx) }));
