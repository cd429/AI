import { z } from "zod";
import { route, body } from "@/lib/api";
import { WatchRule, previewRule } from "@/modules/alerts/service";
export const dynamic = "force-dynamic";
export const POST = route({ write: true, rate: { key: "watch-preview", limit: 60, windowSec: 60 } }, async ({ req, ctx }) => previewRule(ctx, (await body(req, z.object({ rule: WatchRule }))).rule));
