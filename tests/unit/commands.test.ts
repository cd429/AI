import { describe, expect, it } from "vitest";
import { interpret, looksLikeKey } from "@/modules/assistant/commands";

const withResults = { hasResults: true, focusTitle: "Seawall Road closed between Pier Street and Lantern Avenue due to flooding" };
const empty = { hasResults: false };

describe("terminal command interpreter", () => {
  it("maps the owner's spoken-style commands to real actions", () => {
    expect(interpret("Show me the original sources.", withResults).kind).toBe("sources");
    expect(interpret("Compare these records.", withResults).kind).toBe("compare");
    expect(interpret("Open the investigation board.", withResults).kind).toBe("board");
    expect(interpret("Show the event timeline.", withResults).kind).toBe("timeline");
    expect(interpret("Summarize the available evidence.", withResults).kind).toBe("summarize");
    expect(interpret("Generate a briefing.", withResults).kind).toBe("briefing");
    expect(interpret("Show me what remains unverified.", withResults).kind).toBe("unverified");
    expect(interpret("arrange the board by source", withResults)).toEqual({ kind: "board", layout: "source" });
  });
  it("resolves 'this incident' to the current focus and says it did", () => {
    const a = interpret("Search public reports about this incident.", withResults);
    expect(a).toMatchObject({ kind: "search", usedContext: true });
    expect(a.kind === "search" && a.text).toMatch(/^Seawall Road closed/);
  });
  it("asks for results before acting on them", () => {
    expect(interpret("compare these", empty)).toEqual({ kind: "needs-results", wanted: "Compare records" });
  });
  it("treats identifiers as exact lookups and everything else as search", () => {
    expect(interpret("HCTO-CLOSURE-0457", empty)).toEqual({ kind: "lookup", ref: "HCTO-CLOSURE-0457" });
    expect(interpret("REF rec_abc123", empty)).toEqual({ kind: "lookup", ref: "rec_abc123" });
    expect(looksLikeKey("coastal flooding")).toBe(false);
    expect(interpret("public reports about the wildfire", empty)).toMatchObject({ kind: "search" });
    expect(interpret("news about the transit strike", empty)).toMatchObject({ kind: "search", mode: "news" });
    expect(interpret("social posts about flooding", empty)).toMatchObject({ kind: "search", mode: "community" });
  });
});
