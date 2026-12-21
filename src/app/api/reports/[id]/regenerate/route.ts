import { route } from "@/lib/api";
import { regenerate } from "@/modules/reports/service";
export const dynamic = "force-dynamic";
export const POST = route<{ id: string }>({ write: true }, async ({ ctx, params }) => regenerate(ctx, params.id));
