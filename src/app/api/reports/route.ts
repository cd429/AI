import { route, body } from "@/lib/api";
import { ReportCreate, createReport, listReports } from "@/modules/reports/service";
export const dynamic = "force-dynamic";
export const GET = route({}, async ({ ctx }) => ({ reports: await listReports(ctx) }));
export const POST = route({ write: true, perm: "export", rate: { key: "report-create", limit: 30, windowSec: 60 } }, async ({ req, ctx }) => createReport(ctx, await body(req, ReportCreate)));
