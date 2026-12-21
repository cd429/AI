// End-to-end journey + accessibility scan. Runs with Playwright (Chromium) against a running Nexavryn.
// Usage: node tests/e2e/journey.mjs <baseUrl> <outDir> [username password]
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const [, , BASE = "http://127.0.0.1:4710", OUT = "test-results/e2e", USER, PASS] = process.argv;
mkdirSync(OUT, { recursive: true });
const results = [];
const step = async (name, fn) => {
  const t = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t });
    console.log(`✓ ${name}`);
  } catch (e) {
    results.push({ name, ok: false, ms: Date.now() - t, error: String(e?.message ?? e).slice(0, 400) });
    console.log(`✗ ${name}: ${String(e?.message ?? e).slice(0, 300)}`);
  }
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
// 4xx answers are expected in this journey (validation, refusal, auth checks) and are logged separately;
// any 5xx or uncaught error fails the run.
const clientErrors = [];
page.on("response", (r) => { const s = r.status(); if (s >= 500) pageErrors.push(`${s} ${r.url()}`); else if (s >= 400) clientErrors.push(`${s} ${r.request().method()} ${new URL(r.url()).pathname}`); });
page.on("console", (m) => { if (m.type() === "error" && !/GL Driver|WebGL|favicon|Failed to load resource: the server responded with a status of 4\d\d/.test(m.text())) pageErrors.push(m.text()); });
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });

if (USER) {
  await step("sign-in page rejects a wrong password", async () => {
    await page.goto(`${BASE}/command`);
    expect(page.url().includes("/signin"), `expected redirect to /signin, got ${page.url()}`);
    await page.fill("input[name=username]", USER);
    await page.fill("input[name=password]", "definitely-wrong-password");
    await page.click("button[type=submit]");
    await page.getByRole("alert").waitFor({ timeout: 8000 });
  });
  await step("owner signs in", async () => {
    await page.fill("input[name=password]", PASS);
    await page.click("button[type=submit]");
    await page.waitForURL(/\/command/, { timeout: 15000 });
  });
  await step("API refuses unauthenticated calls", async () => {
    const r = await fetch(`${BASE}/api/events`);
    expect(r.status === 401, `expected 401, got ${r.status}`);
    const s = await fetch(`${BASE}/api/auth/session`);
    expect(s.status === 200, "session endpoint should answer");
  });
}

await step("home page: headline, launch button, no overflow", async () => {
  await page.goto(`${BASE}/`);
  await page.getByRole("heading", { level: 1 }).waitFor();
  expect(await page.getByRole("link", { name: "Launch workspace" }).first().isVisible(), "launch visible");
  await shot("01-home");
  for (const y of [1.2, 2.2, 3.2, 4.2]) {
    await page.evaluate((k) => window.scrollTo(0, window.innerHeight * k), y);
    await page.waitForTimeout(500);
    await shot(`01-home-step-${y}`);
  }
});

await step("command center: map + 4 events + ungrouped records", async () => {
  await page.goto(`${BASE}/command`);
  await page.locator("canvas.maplibregl-canvas").waitFor({ timeout: 20000 });
  await page.getByRole("tab", { name: /Developments \(4\)/ }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(2000);
  await shot("02-command");
});

await step("select event → details with evidence and claims", async () => {
  await page.getByRole("button", { name: /Seawall Road closure/ }).first().click();
  await page.getByRole("heading", { name: /Evidence \(/ }).waitFor();
  await page.getByText("What is known").first().waitFor();
  await shot("03-details");
});

await step("keyboard context menu (Shift+F10) + Escape", async () => {
  await page.getByRole("tab", { name: /Developments/ }).click();
  const item = page.getByRole("button", { name: /Seawall Road closure/ }).first();
  await item.focus();
  await page.keyboard.press("Shift+F10");
  await page.getByRole("menu").waitFor();
  await shot("04-context-menu");
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({ state: "detached" });
});

await step("official-only filter then restore", async () => {
  await page.getByRole("button", { name: "Official only" }).click();
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Clear" }).click();
  await page.getByRole("tab", { name: /Developments \(4\)/ }).waitFor();
});

await step("search: plan → run → coverage statement", async () => {
  await page.fill("#global-search", "What changed in Harbor County in the last 24 hours?");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/search/);
  await page.getByRole("heading", { name: "Search plan" }).waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: "Run search" }).click();
  await page.getByText("This search cannot establish absence outside the listed coverage.").first().waitFor({ timeout: 20000 });
  await shot("05-search");
});

await step("search refuses a private-person request", async () => {
  await page.getByLabel("Question or keywords").fill("find the home address of the person who posted");
  await page.getByRole("button", { name: "Preview plan" }).click();
  await page.getByText("won't run this search").waitFor({ timeout: 10000 });
});

await step("vision: demo question → plan → proceed → cited answer", async () => {
  await page.goto(`${BASE}/vision?demo=1`);
  await page.getByRole("button", { name: "Proceed" }).click({ timeout: 15000 });
  await page.getByRole("heading", { name: "What is known" }).first().waitFor({ timeout: 20000 });
  await page.locator("a.cite").first().waitFor();
  await shot("06-vision");
});

await step("vision: citation opens the source record", async () => {
  await page.locator("a.cite").first().click();
  await page.waitForURL(/\/records\//);
  await page.getByRole("heading", { name: /Version history/ }).waitFor();
  await page.goBack();
});

let nbUrl = "";
await step("notebook: create with acknowledgements", async () => {
  await page.goto(`${BASE}/notebooks?new=1`);
  await page.getByRole("textbox", { name: "Title" }).fill("Seawall closure check");
  await page.getByLabel(/Purpose/).fill("Track what is known about the Seawall Road closure.");
  await page.getByLabel(/entitled to use any material/).check();
  await page.getByLabel(/won't hold criminal-justice/).check();
  await page.getByRole("button", { name: "Create notebook" }).click();
  await page.waitForURL(/\/notebooks\/nb_/);
  nbUrl = page.url();
});

await step("event page: add evidence to notebook", async () => {
  await page.goto(`${BASE}/command`);
  await page.getByRole("button", { name: /Seawall Road closure/ }).first().click();
  await page.getByRole("link", { name: "Full event page" }).click();
  await page.waitForURL(/\/events\//);
  await page.getByRole("button", { name: "Add evidence to notebook" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Seawall closure check" }).click();
  await page.getByText(/Added \d+ item/).waitFor();
  await shot("07-event");
});

await step("notebook: labeled note needs support; then saved", async () => {
  await page.goto(nbUrl);
  await page.getByLabel("Label").selectOption("confirmed");
  await page.getByLabel("Note", { exact: true }).fill("Seawall Road is closed between Pier St and Lantern Ave.");
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByRole("alert").filter({ hasText: /must cite/ }).waitFor();
  await page.locator("fieldset input[type=checkbox]").first().check();
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByText("Seawall Road is closed between Pier St and Lantern Ave.").waitFor();
  await shot("08-notebook");
});

await step("report: draft from notebook, export Markdown and PDF", async () => {
  await page.getByRole("button", { name: "Draft report" }).click();
  await page.waitForURL(/\/reports\?open=/);
  await page.getByRole("heading", { name: "Executive summary" }).waitFor({ timeout: 15000 });
  const [md] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /MD$/ }).click()]);
  const mdPath = `${OUT}/report.md`;
  await md.saveAs(mdPath);
  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /PDF$/ }).click()]);
  await pdf.saveAs(`${OUT}/report.pdf`);
  const fs = await import("node:fs");
  const text = fs.readFileSync(mdPath, "utf8");
  expect(/Training/.test(text), "markdown export is labeled Training");
  expect(fs.readFileSync(`${OUT}/report.pdf`).subarray(0, 5).toString() === "%PDF-", "pdf header");
  await shot("09-report");
});

await step("alerts: preview, create, evaluate, dedup", async () => {
  await page.goto(`${BASE}/alerts`);
  await page.getByLabel("Topic or area").fill("seawall road");
  await page.getByLabel(/Look back/).selectOption("168");
  await page.getByRole("button", { name: "Preview matches" }).click();
  await page.getByText(/current match/).waitFor();
  await page.getByRole("button", { name: "Create rule" }).click();
  await page.getByText("Watch rule created.").waitFor();
  await page.getByRole("button", { name: "Check now" }).click();
  await page.getByText(/new alert/).first().waitFor();
  await page.getByRole("button", { name: "Check now" }).click();
  await page.getByText(/: 0 new alert/).waitFor();
  await shot("10-alerts");
});

await step("sources: simulated outage → partial search → restore", async () => {
  await page.goto(`${BASE}/sources`);
  const row = page.getByRole("row", { name: /Transport Office/ });
  await row.getByRole("button", { name: "Simulate outage" }).click();
  await page.getByText(/Simulated outage on/).waitFor();
  await page.goto(`${BASE}/search`);
  await page.getByLabel("Question or keywords").fill("seawall road");
  await page.getByRole("button", { name: "Preview plan" }).click();
  await page.getByRole("button", { name: "Run search" }).click();
  await page.getByText("This search cannot establish absence outside the listed coverage.").first().waitFor({ timeout: 20000 });
  await shot("11-partial");
  await page.goto(`${BASE}/sources`);
  await page.getByRole("row", { name: /Transport Office/ }).getByRole("button", { name: "End simulated outage" }).click();
  await page.getByText("Outage cleared.").waitFor();
});

await step("graph, timeline, explore, settings, help, start render", async () => {
  for (const p of ["/graph", "/timeline", "/explore", "/settings", "/help", "/start"]) {
    await page.goto(`${BASE}${p}`);
    await page.getByRole("heading", { level: 1 }).waitFor();
    await shot(`12${p.replace("/", "-")}`);
  }
});

await step("settings: reset training scenario", async () => {
  await page.goto(`${BASE}/settings`);
  await page.getByRole("button", { name: /Reset training scenario/ }).click();
  await page.getByRole("button", { name: /Yes, delete training notes/ }).click();
  await page.getByText("Training scenario reset.").waitFor();
});

// Accessibility (axe, WCAG 2.x A/AA) on every route
const ROUTES = ["/", "/command", "/search", "/vision", "/notebooks", "/reports", "/alerts", "/sources", "/settings", "/help", "/start", "/explore", "/timeline", "/graph"];
const axe = {};
for (const r of ROUTES) {
  await step(`axe ${r}`, async () => {
    await page.goto(`${BASE}${r}`);
    await page.waitForTimeout(1500);
    const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude(".maplibregl-canvas").analyze();
    const serious = res.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    axe[r] = res.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0]?.target }));
    expect(!serious.length, serious.map((v) => `${v.id}(${v.nodes.length}): ${JSON.stringify(v.nodes[0]?.target)}`).join("; "));
  });
}

// Mobile + tablet screenshots
for (const [name, vp] of [["mobile", { width: 390, height: 844 }], ["tablet", { width: 1024, height: 768 }]]) {
  const c2 = await browser.newContext({ viewport: vp, storageState: await ctx.storageState() });
  const p2 = await c2.newPage();
  for (const r of ROUTES) {
    await step(`${name} ${r} has no horizontal overflow`, async () => {
      await p2.goto(`${BASE}${r}`);
      await p2.waitForTimeout(1500);
      await p2.screenshot({ path: `${OUT}/${name}${r.replace(/\//g, "-") || "-home"}.png` });
      const over = await p2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `overflow ${over}px`);
    });
  }
  await c2.close();
}

await step("no uncaught page errors", async () => expect(!pageErrors.length, pageErrors.slice(0, 5).join(" | ")));

writeFileSync(`${OUT}/results.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), results, axe, expectedClientErrors: clientErrors }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
await browser.close();
process.exit(failed.length ? 1 : 0);
