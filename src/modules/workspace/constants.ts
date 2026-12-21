export const DEMO_WS = "ws_demo";
export const LIVE_WS = "ws_live";
export const OWNER_ID = "usr_owner";
export const DEMO_USER_ID = "usr_demo";

export function wsForMode(mode: "demo" | "public-research") {
  return mode === "demo" ? DEMO_WS : LIVE_WS;
}
