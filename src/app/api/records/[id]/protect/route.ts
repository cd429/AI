import { z } from "zod";
import { route, body } from "@/lib/api";
import { setProtected } from "@/modules/governance/service";
export const dynamic = "force-dynamic";
const B = z.object({ protected: z.boolean(), reason: z.string().trim().max(300).optional() });
export const POST = route<{ id: string }>({ write: true, perm: "protect" }, async ({ req, ctx, params }) => {
  const b = await body(req, B);
  return setProtected(ctx, params.id, b.protected, b.reason ?? null);
});
