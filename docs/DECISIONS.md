# Decisions

Each entry: decision, reason, consequence. Dates are 2026-12-21 unless noted.

| # | Decision | Reason | Consequence |
|---|---|---|---|
| D-001 | Next.js 16 App Router + TypeScript strict, one repo, route handlers as the API | One deployable unit that runs locally and on Vercel | Middleware lives in `src/proxy.ts` (Next 16 naming); params are Promises |
| D-002 | PostgreSQL 16 + PostGIS + pg_trgm + built-in full-text search; no separate search engine | Spatial, text and fuzzy search in one transactional store, zero extra services | Search relevance is tsvector + trigram, explainable per hit |
| D-003 | MapLibre GL globe with local Natural Earth data and local glyphs | Works offline, no keys, no third-party tile terms by default | Street-level basemap is opt-in (OpenFreeMap) |
| D-004 | Two workspaces enforced by DB triggers, not only code | Fictional and real data must never mix | Fixtures can only be seeded into `ws_demo` |
| D-005 | Claims carry explicit supporting and conflicting record IDs; no global confidence score | Spec §11.3; a single score hides disagreement | Event state is reported / corroborated / disputed / corrected / unverified |
| D-006 | Syndicated copies grouped and excluded from independence counts | Prevent one story counting as many | `syndication_group`, `original_record_id` |
| D-007 | Deterministic assistant by default with citation validation | Useful with no paid key; cannot invent sources | Local model optional; cloud model off |
| D-008 | Durable jobs table with SKIP LOCKED leases; same `tick()` for worker and HTTP cron | Works with a resident worker locally and on serverless | Hosted runs a daily cron |
| D-009 | Restricted-intent refusal before planning | No private-person discovery or tracking (spec, owner constraints) | Refusals are explained, with safer alternatives |
| D-010 | Attachments stored in the database | Same behaviour locally and hosted; backups include them | Upload size capped (5 MB default) |
| D-011 | Sign-in only, single owner, scrypt, lockout | Owner asked for sign-in only, no sign-ups | Owner set with `scripts/set-owner.ts` |
| D-012 | CSRF double-submit + Origin check | Cookie sessions need CSRF protection | Client `api()` adds the header automatically |
| D-013 | Hosting on Vercel, not Cloudflare Workers | Owner instruction ("use vercel not wrangler") | Domain DNS stays on Cloudflare, pointed at Vercel |
| D-014 | Reuse Supabase project `sentinel-test`, overwrite old Sentinel tables | Owner instruction; FleetX8, ShiftZulu, dtg-website explicitly off-limits | Old Sentinel public tables dropped; Meridian lives in schema `meridian` |
| D-015 | Dedicated DB role + private schema outside the Supabase Data API | The old project had RLS off on its public tables; a private schema with no anon grants removes that exposure | App connects as `meridian_app` through the session pooler |
| D-016 | Verify TLS for every non-loopback database, bundling the public Supabase Root 2021 CA | Avoid `rejectUnauthorized:false`; the CA download host was unreachable from the build container, so the certificate was taken from three independent public repositories with identical SHA-256 | `src/lib/certs/supabase-root-2021.ts` |
| D-017 | Deploy from branch `meridian` of the existing `cd429/AI` repo into the existing `nexavryn` Vercel project | That project already owned nexavryn.app; owner approved this route; `main` stays untouched | Production branch setting still says `main` (see DEPLOYMENT.md) |
| D-018 | Hosted copy: external collection off, synthetic demo seeded on first use | Spec: remote preview synthetic only; no free persistent collector on serverless | Public-research workspace exists but is empty until collection is enabled deliberately |
| D-019 | ESLint `react-hooks/set-state-in-effect` disabled | Pages hydrate from local/session storage and fetch in effects by design; the React Compiler is not enabled | All other recommended rules pass with zero warnings |
| D-020 | Owner password typed by the owner, never by the build assistant, on the live site | Safety rule for real credentials | First live sign-in was done by the owner in the browser pane |
