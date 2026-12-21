import { route } from "@/lib/api";
import { getRun, cancelRun } from "@/modules/search/engine";
export const dynamic = "force-dynamic";
export const GET = route<{ id: string }>({}, async ({ ctx, params }) => getRun(ctx, params.id));
export const DELETE = route<{ id: string }>({ write: true }, async ({ ctx, params }) => ({ cancelled: await cancelRun(ctx, params.id) }));
