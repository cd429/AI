@AGENTS.md

# NEXAVRYN notes for coding agents

- Read `ARCHITECTURE.md` first; `DEVELOPMENT_STATUS.md` is the status record. Keep it up to date.
- Next.js 16: middleware is `src/proxy.ts`; `cacheComponents` is off. Check `node_modules/next/dist/docs/` before using an API.
- Plans and entitlements live only in `src/config/plans.ts`.
- Inside `withUser`/`withSystem` transactions, run queries sequentially (no `Promise.all`).
- Engines in `src/engine/` stay pure and deterministic: no I/O, no AI calls.
- Never execute uploaded code. Never send source code to an AI provider. Never log secrets.
- Do not claim certifications, customers or metrics in marketing copy. Label synthetic demo data.
- Checks: `npm run typecheck`, `npx eslint src scripts tests`, `npx vitest run`, `npm run test:db` (needs `TEST_DATABASE_ADMIN_URL`, `TEST_DATABASE_URL`), `npm run test:e2e` (needs a running server; `CHROMIUM_PATH` if Playwright's browser is unavailable), `npm run build`.
