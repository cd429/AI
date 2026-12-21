import { route } from "@/lib/api";
import { ensureDemoSeeded } from "@/modules/demo/seed";
import { capabilities } from "@/modules/settings/capabilities";
export const dynamic = "force-dynamic";
export const GET = route({}, async ({ ctx }) => {
  if (ctx.mode === "demo") await ensureDemoSeeded();
  return capabilities(ctx);
});
