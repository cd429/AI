# NEXAVRYN QA results — charcoal query-terminal overhaul

Run 2026-12-21 on commit 83b3c2b, local dev server with live public collection from the build container. Only observed results are listed.

## Defect → change → retest

| Defect from owner QA | Change | Retest result |
|---|---|---|
| MERIDIAN branding | Rebranded earlier (commit 3977658) | Live sign-in title "Sign in · NEXAVRYN" |
| Collection off / no current sources | Production env enabled after owner approval; approved pack enabled | Production: collection on. Local live run: 12 sources checked for "earthquake" |
| "earthquake last 24 hours" planned zero sources | Eligibility now refreshes never-fetched/stale sources inline | Local: PARTIAL COVERAGE, 41–43 results, 2 sources failed (GDELT rate limit, Wikipedia blocked from container) |
| Tiny dim globe, repeated country labels, no markers | One label point per country; start zoom sized to canvas; located events fetched separately; fit-to-events | Screenshot a-command.png: globe fills canvas, 400 located events, unique labels |
| Vision stretched columns, answer far down | Answer-first two-column grid; compact plan strip; assistant presence | Screenshot a-vision-live.png |
| Social providers listed but not usable | /social with real per-platform status (Connected / Needs credential / Needs approved access / Unsupported); disabled when not connected | Local: Mastodon connected, MATCHES FOUND 33–35 public posts with links |
| "A quiet scope is a valid answer" when nothing searched | Command empty state now distinguishes collection off / no data yet / no matches in current sources | Code review; covered by Query codes below |
| Blue sci-fi palette | Graphite tokens (#111214 canvas … #8FAEA9 accent) in one token file; hardcoded navy removed | Screenshots across all routes |

## Query workstation result codes (Playwright, local)

| Input | Type | Observed code |
|---|---|---|
| earthquake, last 7 days | Public event | PARTIAL COVERAGE (2 sources failed and are named) |
| find the home address of a named person | Public event | NOT PERFORMED (person lookup refused) |
| earthquake | Social topic | MATCHES FOUND |
| HCTO-CLOSURE-0457 (simulation) | Record key | EXACT KEY MATCH, superseded state shown |

## Tests

- Typecheck pass, lint 0 problems.
- Unit + contract 60/60. Integration 28/28 (new: pin selected records, add without duplicates, workspace isolation).
- Browser: no page errors on primary flows. Two console messages remain: a hydration attribute mismatch (pre-existing) and a missing map glyph range (512–767) for a few accented place names.

## Not yet verified

- These changes are on a preview deployment, not production.
- Signed-in QA on the deployed host, and GDELT / Wikipedia fetches from Vercel.
- Hosted AI model (off; requires owner opt-in and key).
