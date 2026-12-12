// Captures screenshots of the running app and reports console/page errors.
// Usage: BASE_URL=http://localhost:3000 OUT=./tmp/shots node scripts/screenshots.mjs [public|app|all]
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.OUT ?? "./tmp/shots";
const which = process.argv[2] ?? "all";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [];
async function newPage(ctx, mobile) {
  const page = await ctx.newPage();
  if (mobile) await page.setViewportSize({ width: 390, height: 844 });
  page.on("pageerror", (e) => errors.push(`[pageerror] ${page.url()} ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`[console] ${page.url()} ${m.text().slice(0, 300)}`); });
  page.on("response", (r) => { if (r.status() >= 500) errors.push(`[${r.status()}] ${r.url()}`); });
  return page;
}
async function shot(page, path, name, opts = {}) {
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(opts.wait ?? 400);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: opts.full ?? false });
  console.log("shot", name, page.url());
}

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: process.env.THEME === "dark" ? "dark" : "light" });
if (process.env.THEME === "dark") await ctx.addInitScript(() => localStorage.setItem("nx-theme", "dark"));
const page = await newPage(ctx);

if (which === "public" || which === "all") {
  for (const [p, n] of (process.env.PUBLIC_PAGES ?? "/:home,/pricing:pricing,/demo:demo,/security:security,/login:login,/register:register").split(",").map((s) => s.split(":"))) {
    await shot(page, p, `public-${n}`, { full: n === "home" });
  }
}

if (which === "app" || which === "all") {
  const email = `founder+${Date.now()}@example.com`;
  await page.goto(BASE + "/register", { waitUntil: "networkidle" });
  await page.fill('input[name="name"]', "Demo Founder");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', "CorrectHorse42!");
  await page.check('input[name="accept"]');
  await Promise.all([page.waitForURL(/onboarding/, { timeout: 30000 }), page.click('button[type="submit"]')]);
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${OUT}/app-onboarding.png` });
  await Promise.all([page.waitForURL(/applications\/[0-9a-f-]{36}/, { timeout: 60000 }), page.click("text=Load demo application")]);
  await page.waitForLoadState("networkidle");
  const appUrl = new URL(page.url()).pathname;
  const pages = [
    ["/app", "command-center"], ["/app/applications", "portfolio"], [appUrl, "app-overview"], [`${appUrl}/blueprint`, "blueprint"],
    [`${appUrl}/architecture`, "architecture"], [`${appUrl}/changes`, "changes"], [`${appUrl}/risks`, "risks"], [`${appUrl}/continuity`, "continuity"],
    [`${appUrl}/settings`, "app-settings"], ["/app/cost", "cost"], ["/app/activity", "activity"], ["/app/notifications", "notifications"],
    ["/app/settings", "settings"], ["/app/billing", "billing"], ["/app/applications/new", "new-app"],
  ];
  for (const [p, n] of pages) await shot(page, p, `app-${n}`, { wait: n === "architecture" ? 1200 : 400 });
  const m = await newPage(ctx, true);
  await shot(m, "/app", "mobile-command-center");
  await shot(m, `${appUrl}/changes`, "mobile-changes");
  await m.close();
  // Exports
  for (const q of ["kind=context&format=claude", "kind=recovery&format=html", "kind=blueprint"]) {
    const r = await page.request.get(`${BASE}/api/applications/${appUrl.split("/").pop()}/export?${q}`);
    console.log("export", q, r.status(), r.headers()["content-disposition"]);
  }
  console.log("APP_URL", appUrl, "EMAIL", email);
}

await browser.close();
console.log(errors.length ? `ERRORS (${errors.length}):\n` + [...new Set(errors)].join("\n") : "NO ERRORS");
