import { z } from "zod";
import { route, body } from "@/lib/api";
import { addNote, NoteCreate, NoteUpdate, updateNote } from "@/modules/notebooks/service";
export const dynamic = "force-dynamic";
export const POST = route<{ id: string }>({ write: true }, async ({ req, ctx, params }) => addNote(ctx, params.id, await body(req, NoteCreate)));
export const PATCH = route<{ id: string }>({ write: true }, async ({ req, ctx, params }) => {
  const b = await body(req, NoteUpdate.extend({ noteId: z.string().max(40) }));
  return updateNote(ctx, params.id, b.noteId, b);
});
