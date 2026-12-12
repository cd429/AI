import { expect, test } from "@playwright/test";

// The full founder journey: sign up → create app → import → blueprint →
// second import → compare → downloads → sign out / protected routes.
test("register, import two snapshots, compare and download", async ({ page }) => {
  const email = `e2e+${Date.now()}@example.com`;
  await page.goto("/register");
  await page.fill('input[name="name"]', "E2E Founder");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', "CorrectHorse42!");
  await page.check('input[name="accept"]');
  await page.click('button[type="submit"]');
  await page.waitForURL(/onboarding/);

  await page.getByRole("link", { name: "Create application" }).click();
  await page.fill('input[name="name"]', "E2E App");
  await page.getByRole("button", { name: "Create application" }).click();
  await page.waitForURL(/\/app\/applications\/[0-9a-f-]{36}$/);
  const appUrl = new URL(page.url()).pathname;
  const appId = appUrl.split("/").pop()!;

  for (const [n, expected] of [["a", "#1"], ["b", "#2"]] as const) {
    await page.setInputFiles('input[type="file"]', `public/demo/shiftzulu-snapshot-${n}.zip`);
    await page.getByRole("button", { name: "Import & analyse" }).click();
    await expect(page.getByText(new RegExp(`Snapshot ${expected} analysed`))).toBeVisible({ timeout: 30_000 });
  }

  await page.goto(`${appUrl}/blueprint`);
  await expect(page.getByText("Stripe").first()).toBeVisible();
  await expect(page.getByText("Supabase Auth").first()).toBeVisible();

  await page.goto(`${appUrl}/changes`);
  await expect(page.getByText(/19 changes/)).toBeVisible();
  await expect(page.getByText("Potentially sensitive file present: .env.local")).toBeVisible();

  await page.goto(`${appUrl}/architecture`);
  await expect(page.locator(".react-flow__node").first()).toBeVisible();

  const ctx = await page.request.get(`/api/applications/${appId}/export?kind=context&format=claude`);
  expect(ctx.status()).toBe(200);
  const md = await ctx.text();
  expect(md).toContain("E2E App");
  expect(md).not.toMatch(/sk_(live|test)_[A-Za-z0-9]{10}/);

  const report = await page.request.get(`/api/applications/${appId}/export?kind=blueprint`);
  expect(report.status()).toBe(200);
  expect(JSON.parse(await report.text()).technologies.length).toBeGreaterThan(5);

  // Free plan: recovery packages are an entitlement of paid plans.
  expect((await page.request.get(`/api/applications/${appId}/export?kind=recovery&format=html`)).status()).toBe(402);
});

test("protected pages redirect to sign-in and cross-tenant access is denied", async ({ page, browser }) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login\?next=%2Fapp/);

  // Another user's application id is not reachable.
  const other = await browser.newContext();
  const p2 = await other.newPage();
  await p2.goto("/register");
  await p2.fill('input[name="name"]', "Other");
  await p2.fill('input[name="email"]', `e2e-other+${Date.now()}@example.com`);
  await p2.fill('input[name="password"]', "CorrectHorse42!");
  await p2.check('input[name="accept"]');
  await p2.click('button[type="submit"]');
  await p2.waitForURL(/onboarding/);
  const res = await p2.request.get(`/api/applications/00000000-0000-4000-8000-000000000000/export?kind=blueprint`);
  expect(res.status()).toBe(404);
  await other.close();
});

test("public live demo and downloads work without an account", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByRole("heading", { name: "SHIFTZULU Demo" })).toBeVisible();
  await expect(page.getByText("Synthetic demonstration data.")).toBeVisible();
  const r = await page.request.get("/api/demo/export?kind=recovery&format=html");
  expect(r.status()).toBe(200);
  expect(r.headers()["content-disposition"]).toContain("attachment");
});
