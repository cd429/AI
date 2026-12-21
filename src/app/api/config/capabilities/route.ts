import { after } from "next/server";
import { route } from "@/lib/api";
import { ensureDemoSeeded, ensureSourceRows } from "@/modules/demo/seed";
import { maybeCollectOnVisit } from "@/modules/jobs/on-visit";
import { capabilities } from "@/modules/settings/capabilities";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const GET = route({}, async ({ ctx }) => {
  if (ctx.mode === "demo") await ensureDemoSeeded();
  else {
    await ensureSourceRows();
    if (ctx.authenticated) {
      after(async () => {
        try {
          await maybeCollectOnVisit();
        } catch (e) {
          console.error(`collection: on-visit pass failed: ${(e as Error).message.slice(0, 200)}`);
        }
      });
    }
  }
  return capabilities(ctx);
});
