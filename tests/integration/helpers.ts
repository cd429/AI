import type { RequestContext } from "@/lib/context";
import { DEMO_WS, LIVE_WS, OWNER_ID } from "@/modules/workspace/constants";
export const demo: RequestContext = { mode: "demo", workspaceId: DEMO_WS, synthetic: true, actor: OWNER_ID, authenticated: true, csrfToken: null, role: "owner", purpose: null, caseRef: null };
export const live: RequestContext = { mode: "public-research", workspaceId: LIVE_WS, synthetic: false, actor: OWNER_ID, authenticated: true, csrfToken: null, role: "owner", purpose: "integration test", caseRef: "TEST-1" };
