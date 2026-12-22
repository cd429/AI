# NEXAVRYN build status

Governing spec: "NEXAVRYN — Master Full-Stack Intelligence Operating System Redesign" (22 Dec 2026), uploaded by the owner. Where it conflicts with earlier prompts it wins. This file records only verified facts.

## Baseline (verified on the current branch, 22 Dec 2026)

- Branch `meridian` of cd429/AI, Vercel project `nexavryn`, production domain https://nexavryn.app. `main` still holds the older app and is not used.
- Next 16.5.3, React 19, Postgres (Supabase project, schema `meridian`, role `meridian_app`).
- Production env: `AUTH_REQUIRED=true`, `APP_MODE=public-research`, `EXTERNAL_COLLECTION_ENABLED=true` (owner-approved 21 Dec), `WORKER_ENABLED=false`, no model key (`MODEL_PROVIDER` unset, so deterministic).
- Branding is already NEXAVRYN everywhere a user sees it. Internal names such as the `meridian` schema stay as they are.
- The graphite token set in section 6 of the spec is already in `src/styles/tokens.css`, with the same hex values.

## Defect ledger (spec section 2 → code → test)

| # | Observed symptom (old preview nexavryn-ecqogvb0q) | State on current branch | Fix / evidence |
|---|---|---|---|
| 1 | MERIDIAN branding | Fixed earlier | Shell, sign-in and metadata say NEXAVRYN |
| 2 | Collection off (`EXTERNAL_COLLECTION_ENABLED=false`) | Fixed in prod env 21 Dec, owner-approved | Vercel env listing |
| 3 | No source had ever fetched | **Confirmed in prod on 21 Dec: 0 connector runs**. Cause: collection only started on an owner visit or the daily cron, and neither had run since the env change | `ddcd9c0`: "Run all sources now" (`POST /api/sources/refresh`), signed-in visits pull all sources every 30 min, and the cron now pulls all sources. Deployed to prod 21 Dec. **Verified in production:** pulls ran at 20:03 UTC on 21 Dec (owner session) and 06:15 UTC on 22 Dec (cron, 19 of 22 succeeded). 2,919 live records and 2,467 events are stored. GDELT fails from Vercel (HTTP 429 / fetch failed) and EONET timed out once and then succeeded. |
| 4 | Worker "Not seen yet" | No always-on worker on Vercel (by design) | Durable jobs table + daily Vercel Cron + on-visit pass with advisory lock; run results persisted in `connector_runs` |
| 5 | Answers were templates | Still deterministic; labeled as such | A hosted model needs the owner's key and opt-in (see owner checklist) |
| 6 | "earthquake last 24 hours" planned zero sources | Cause was #2/#3 | Live search now pulls never-fetched sources in the request (`createRun` refresh-now path) |
| 7 | Tiny globe, repeated labels | Map workspace rebuilt in the charcoal overhaul; now also at `/dashboard` | Needs a deployed screenshot with real events after the first pull |
| 8 | Vision answer below the fold | Rebuilt as answer-first in the redesign | Deployed QA pending |
| 9 | Social providers listed but unusable | Mastodon hashtag timelines live; others show Not Connected with the documented reason | Data Sources page |
| 10 | "A quiet scope is a valid answer" | Removed | Result codes: MATCHES FOUND, NO MATCHES IN SEARCHED COVERAGE, NO ELIGIBLE SOURCES, PARTIAL COVERAGE, ERROR, CANCELLED |

## This milestone (22 Dec)

- New no-key connectors:
  - `rdap-domain`: registry RDAP through a bundled IANA bootstrap snapshot (publication 2026-12-02). It keeps dates, status, registrar and nameservers. Registrant contacts are dropped. TLDs not in the snapshot are refused with a clear reason.
  - `usaspending-awards`: federal contract awards by keyword (POST `spending_by_award`), for the last 2 years.
- `safeFetch` supports a JSON POST body for documented POST read APIs. It does not follow redirects for POST.
- The domain identifier routes `example.com` (or `domain example.com`) to a live RDAP lookup with a return sheet.
- `/dashboard` route. "Map" in the navigation is renamed Dashboard, and `/command` stays as an alias.
- Catalog entries: VirusTotal (Not Connected, needs key), NOAA CO-OPS (adapter not shipped), FL511 (link-only), WorldCam.io (blocked).
- Data Sources lists official link-only resources with nothing pre-filled: ICANN Lookup, VirusTotal, FL511, Claim Your Cash Florida, MissingMoney.
- Tests:
  - unit: 75/75, including `tests/unit/rdap-spending.test.ts`, which checks that registrant data is dropped and that a 404 is treated as no match
  - integration: 36/36
  - typecheck: clean
  - lint: clean

## P0 acceptance (spec section 17): status

| Check | Status |
|---|---|
| 1 Auth, isolation, tests | Pass locally (36 integration tests) |
| 2 USGS query | Data layer verified (52 stored records, cron 22 Dec). UI query screenshot pending |
| 3 NWS query | Data layer verified (1,325 alerts) |
| 4 EONET/GDACS | Data layer verified (101 / 299) |
| 5 GDELT news | **Failing from Vercel**: 429 and network errors. Recorded as a provider failure, never substituted with fixtures |
| 6 RDAP example.com | Adapter + tests done; deployed verification pending |
| 7 SEC / USAspending | USAspending done, deployed verification pending. SEC EDGAR blocked: needs `SOURCE_HTTP_CONTACT` (owner's contact for SEC's User-Agent rule) |
| 8 NO ELIGIBLE SOURCES | Implemented |
| 11 VirusTotal link-only | Done |
| 12 FL511 / consumer links link-only, WorldCam blocked | Done |

## Owner checklist (only genuine blockers)

1. None required for collection: it now runs on its own (cron + signed-in visits).
2. Optional: set `SOURCE_HTTP_CONTACT` in Vercel to your own contact address to enable SEC EDGAR (SEC requires it in the User-Agent).
3. Optional: hosted model (Anthropic key and daily limit in Vercel) if you want a conversational assistant beyond the deterministic mode.
4. Optional: VirusTotal key, NASA FIRMS MAP_KEY, ReliefWeb appname. Each is free but needs your own account.

## Rollback

Every production deploy is a Vercel deployment of a pinned `meridian` commit. Roll back by promoting the previous deployment. Migrations are additive.

## 22 Dec: real sources only

The owner asked: "quit using fictional data bring real sources in". New `TRAINING_MODE_ENABLED` flag. When it is unset it defaults to off whenever `APP_MODE=public-research`, which is the case in production. With the flag off:

- every request resolves to the live workspace, even with an old training-mode cookie;
- `/api/mode` refuses to switch to training;
- the mode switch and "Try the fictional exercise" are hidden;
- `/` goes straight to the live terminal.

Fictional examples were removed from terminal help, chips, Getting started and Help. They now point at live sources: earthquakes, NWS warnings, recalls, CVEs, domains and federal contracts. The training dataset and its tests stay in the repository (local/dev default) but are unreachable on this deployment.
