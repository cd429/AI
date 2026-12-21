import { route, body } from "@/lib/api";
import { createNotebook, listNotebooks, NotebookCreate } from "@/modules/notebooks/service";
export const dynamic = "force-dynamic";
export const GET = route({}, async ({ ctx }) => listNotebooks(ctx));
export const POST = route({ write: true }, async ({ req, ctx }) => createNotebook(ctx, await body(req, NotebookCreate)));
