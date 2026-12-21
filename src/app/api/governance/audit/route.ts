import { z } from "zod";
import { route, searchParams } from "@/lib/api";
import { auditLog } from "@/modules/governance/service";
export const dynamic = "force-dynamic";
const Q = z.object({ action: z.string().regex(/^[a-z.\-]{1,60}$/).optional(), limit: z.coerce.number().int().min(1).max(500).optional(), before: z.coerce.number().int().positive().optional() });
export const GET = route({ perm: "view_audit" }, async ({ req, ctx }) => auditLog(ctx, searchParams(req, Q)));
