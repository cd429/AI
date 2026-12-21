import { z } from "zod";
import { route, body, searchParams } from "@/lib/api";
import { ReportEdit, deleteReport, editReport, getReport } from "@/modules/reports/service";
export const dynamic = "force-dynamic";
const Q = z.object({ version: z.coerce.number().int().positive().optional() });
export const GET = route<{ id: string }>({}, async ({ req, ctx, params }) => getReport(ctx, params.id, searchParams(req, Q).version));
export const PATCH = route<{ id: string }>({ write: true }, async ({ req, ctx, params }) => editReport(ctx, params.id, await body(req, ReportEdit)));
export const DELETE = route<{ id: string }>({ write: true }, async ({ ctx, params }) => {
  await deleteReport(ctx, params.id);
  return { ok: true };
});
