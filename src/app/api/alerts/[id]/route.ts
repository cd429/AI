import { z } from "zod";
import { route, body } from "@/lib/api";
import { setAlertStatus } from "@/modules/alerts/service";
export const dynamic = "force-dynamic";
const S = z.object({ status: z.enum(["seen", "acknowledged", "snoozed", "new"]), snoozeHours: z.number().int().min(1).max(168).optional() });
export const PATCH = route<{ id: string }>({ write: true }, async ({ req, ctx, params }) => {
  const b = await body(req, S);
  await setAlertStatus(ctx, params.id, b.status, b.snoozeHours);
  return { ok: true };
});
