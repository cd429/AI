# NEXAVRYN development status

Last updated: 2026-12-12. Branch: `product-pivot`.

NEXAVRYN is a Software Operations Intelligence platform: **"AI builds it. We keep you in control."**
This file is the honest record of what exists, what was verified, and what is still needed before launch.

## Summary

The weekend prototype is complete. All 20 required items exist and run locally against Postgres.
Nothing is deployed. Stripe runs in a labeled dev mode (no keys yet), and email is printed to the
server log until a Resend key is added.

## Feature completion matrix

| # | Required item | Status | Where |
|---|---|---|---|
| 1 | Marketing website | Done | `src/app/(marketing)`: home, product, features, pricing, demo, docs, integrations, security, about, contact, changelog, roadmap, blog, legal, login, register |
| 2 | Secure auth | Done | `src/lib/auth`: scrypt passwords, hashed session tokens, rate limits, email verification, password reset |
| 3 | Workspace / organization | Done | Orgs, roles (owner/admin/developer/analyst/viewer), invitations, org switcher, Postgres RLS |
| 4 | App creation | Done | `/app/applications/new`, settings, archive, delete |
| 5 | Safe ZIP import | Done | `src/engine/archive.ts`: bounded inflate, path traversal, symlinks, entry and size limits, sensitive files excluded unread |
| 6 | Deterministic technology detection | Done | `src/engine/catalog.ts`, `detectors.ts` (no AI) |
| 7 | Blueprint | Done | `src/engine/blueprint.ts`, Blueprint page with ownership notes |
| 8 | React Flow architecture map | Done | `architecture-map.tsx`: drag, save layout, PNG and SVG export (structure as JSON via the blueprint export) |
| 9 | Structured snapshots | Done | `repository_snapshots` table, stored blueprint JSON |
| 10 | Snapshot comparison | Done | `src/engine/delta.ts`, Changes page with any two snapshots |
| 11 | Evidence-based change intelligence | Done | 26 rules, each change carries file evidence, review status |
| 12 | Risk findings | Done | `src/engine/risk.ts`: 14 rules, status workflow, manual risks |
| 13 | AI context package download | Done | Continuity page, Markdown or JSON, choose sections |
| 14 | Recovery documentation | Done | Markdown, JSON and printable HTML (paid plans) |
| 15 | Cost simulator | Done | `/app/cost` and the public demo, formulas shown |
| 16 | Synthetic "SHIFTZULU Demo" | Done | `demo/` snapshots run through the real engine, labeled synthetic |
| 17 | Responsive UI | Done | Mobile navigation, checked in mobile screenshots |
| 18 | Automated tests | Done | 47 unit, 10 database isolation, 3 end-to-end |
| 19 | Deployment docs | Done | `DEPLOYMENT.md`, `FOUNDER_CHECKLIST.md` |
| 20 | Production build verification | Done | `npm run build` passes; e2e passes against `next start` |

Also done: admin ("Founder") console with metrics, feature flags, plan view, failed jobs, support
inbox, account suspension, all audited; 7 legal drafts marked DRAFT; centralized plans in
`src/config/plans.ts`; Stripe checkout, portal and webhook in test mode; SEO, Open Graph image,
sitemap and robots; light theme by default with optional dark mode.

## Test results (2026-12-12)

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npx eslint src scripts tests` | Pass, 0 problems |
| `npx vitest run` (unit) | 47 passed |
| `npm run test:db` (RLS isolation against Postgres 16) | 10 passed |
| `npm run test:e2e` (Playwright, Chromium) | 3 passed against dev server and against the production build |
| `npm run build` | Pass, 65 routes |
| Production server smoke test | `/api/health` ok; CSP with nonce, HSTS, X-Frame-Options DENY present |
| Screenshots of every page (light, dark, mobile) | No console or page errors |

## Current work

Deploying (approved by the founder on 2026-12-12): Vercel project `nexavryn` (Hobby) builds from
`main`; database is the Supabase project "Nexavryn" (ca-central-1, Free plan), set up with
`db/supabase-setup.sql` plus Supabase hardening (public data API roles revoked). Domain:
nexavryn.app (registered at Cloudflare). Email (Resend) and Stripe are not connected yet.

## Remaining work (not built yet)

These are not exposed in navigation, and the site calls them "Planned" where mentioned.

- GitHub App connection and scheduled re-scans (today, snapshots are uploaded as ZIP files).
- Uptime monitoring and alerts (SSRF protection will be needed when this is built).
- Multi-factor authentication and sign-in with Google/GitHub.
- Optional AI summaries (the product works without any AI provider; none is called).
- Live Stripe billing (only test mode is wired; live keys are refused unless `STRIPE_ALLOW_LIVE=true`).
- Background job queue for large archives (scans run inside the upload request, 4 MB limit).

## Known issues

- Email is only printed to the server log until `RESEND_API_KEY` is set. Untested against Resend.
- Stripe flows are untested end to end because no test keys exist yet.
- On the Free plan the in-app demo application cannot download recovery packages (a paid feature);
  the public demo page can.
- Uploads are limited to 4 MB because Vercel limits request bodies; large repos must remove
  `node_modules`, build output and assets before zipping.
- Database TLS does not verify the certificate unless `DATABASE_CA_CERT` is set (see `SECURITY.md`).
- Legal pages are drafts with [bracket] placeholders and need a lawyer's review.
- Technology detection covers the catalog in `src/engine/catalog.ts`; unknown tools are not detected.

## Deployment blockers

1. Hosting accounts (Vercel, Supabase, Resend) created by the founder.
2. A domain name.
3. Founder approval to deploy.
4. Stripe test keys (optional for launch; the app runs in dev mode without them).

## Founder actions required

See `FOUNDER_CHECKLIST.md` for the step-by-step list.
