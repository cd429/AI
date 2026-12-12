import { defineConfig } from "@playwright/test";

// Runs against an already-running app (npm run dev or npm start) with
// REQUIRE_EMAIL_VERIFICATION=false and a migrated database.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  retries: 0,
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
    trace: "retain-on-failure",
  },
});
