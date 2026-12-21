import { describe, expect, it } from "vitest";
import { hashPassword, validatePasswordPolicy, verifyPassword } from "@/lib/auth";
import { toCsv, toHtml } from "@/modules/reports/render";
import type { ReportContent } from "@/modules/reports/service";

describe("passwords", () => {
  it("hashes with scrypt and verifies", async () => {
    const h = await hashPassword("correct horse battery staple");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("correct horse battery staple", h)).toBe(true);
    expect(await verifyPassword("wrong password here", h)).toBe(false);
  });
  it("requires at least 12 characters", () => {
    expect(validatePasswordPolicy("short")).not.toBeNull();
    expect(validatePasswordPolicy("long-enough-pass")).toBeNull();
  });
});

const content = (title: string, excerpt: string): ReportContent => ({
  header: { title, generatedAt: "2026-12-20T22:00:00Z", mode: "demo", timezone: "America/New_York", workspace: "ws_demo", synthetic: true, author: "owner", scenarioTime: null, label: "Training • Fictional" },
  scope: { question: null, since: null, until: null, region: null, filters: [], searched: [], notSearched: [] },
  executiveSummary: [], findings: [], chronology: [], notes: [], gaps: [], methodology: [], tasks: [],
  evidence: [{ ref: "E1", recordId: "rec_x", version: 1, title, publisher: "P", url: null, published: null, occurred: null, occurredPrecision: null, retrieved: null, status: "current", excerpt, excerptPolicy: "permitted excerpt", relevance: "" }],
  review: { status: "draft", note: null, reviewedAt: null },
});

describe("report rendering", () => {
  it("neutralizes CSV formula injection", () => {
    const csv = toCsv(content("=HYPERLINK(\"http://x\")", "+cmd|' /C calc'!A0"));
    expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m);
    expect(csv).toContain("'=HYPERLINK");
  });
  it("escapes HTML", () => {
    const html = toHtml(content("<script>alert(1)</script>", "<img src=x onerror=alert(1)>"), { reportId: "r", version: 1, snapshotAt: "2026-12-20T22:00:00Z" });
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img src=x");
  });
});
