import { route } from "@/lib/api";
import { capabilities } from "@/modules/settings/capabilities";
export const dynamic = "force-dynamic";
export const GET = route({}, async ({ ctx }) => capabilities(ctx));
