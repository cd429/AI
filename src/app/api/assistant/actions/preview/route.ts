import { z } from "zod";
import { route, body } from "@/lib/api";
import { ActionSuggestion } from "@/modules/assistant/answer";
export const dynamic = "force-dynamic";
/** Validates a typed action and states what it would do. Nothing executes here. */
export const POST = route({ write: true }, async ({ req }) => {
  const a = await body(req, z.object({ action: ActionSuggestion }));
  const needsConfirm = a.action.classification === "external" || a.action.classification === "private-save";
  return { action: a.action, executes: false, requiresConfirmation: needsConfirm, explanation: needsConfirm ? "This saves or sends data; you'll be asked to confirm." : "Read-only or reversible view change." };
});
