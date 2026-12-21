import { route, body } from "@/lib/api";
import { answer, AnswerRequest } from "@/modules/assistant/answer";
export const dynamic = "force-dynamic";
export const POST = route({ write: true, rate: { key: "answer", limit: 40, windowSec: 60 } }, async ({ req, ctx }) => answer(ctx, await body(req, AnswerRequest)));
