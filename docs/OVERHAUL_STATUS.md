# NEXAVRYN overhaul status

Updated 2026-12-21. Only results that were actually observed are recorded here. "Not verified" means not yet checked, not "failed".

## Delivered

| Area | State | Evidence |
|---|---|---|
| Rebrand to NEXAVRYN | Done | Live sign-in page title "Sign in · NEXAVRYN" |
| Real collection from deployed host | Enabled in production | `EXTERNAL_COLLECTION_ENABLED=true`, `APP_MODE=public-research`; approved pack enabled in `ws_live` |
| Truthful coverage | Done | Search coverage separates checked / attempted-and-failed / not checked; failed sources never count as searched |
| On-demand + scheduled collection | Done | Searches fetch stale or never-fetched sources inline; opening the live workspace refreshes due sources (at most every 10 min); daily cron |
| News / web search | GOV.UK search, Wikipedia, GDELT adapters | GOV.UK verified from container; Wikipedia and GDELT need verification from Vercel (container blocks/limits them) |
| Social Signals | Done, real connectors only | mastodon.social public hashtag timelines; results labelled "unverified lead"; no author profiling |
| Investigation Board | Done | Typed, sourced edges; pan/zoom; radial/source/chronology layouts; inspector; compare; notes; list view; undo |
| Records Terminal | Done | Original transaction log with HIT / NO HIT IN CHECKED COVERAGE / NOT SEARCHED / REFUSED; public sources only; private-person queries refused |
| Assistant provider abstraction | Done | Deterministic (default), local loopback model, hosted Anthropic model (off until owner opt-in with key and daily cap) |
| Vision tall-column bug | Fixed | Three independent columns; screenshot at 1440 and 1920 |
| Globe duplicate country labels | Fixed | One label point per country from Natural Earth LABEL_X/Y |
| Command map showing too few events | Fixed | Located events fetched separately; local live data went from 1 to 400 events on the map |

## Tests (local, 2026-12-21)

- Typecheck: pass. Lint: 0 problems.
- Unit + contract: 60/60. Integration: 27/27.
- Playwright: board, terminal, Vision and Command screenshots with no page errors.

## Not yet verified

- Signed-in live QA on nexavryn.app (waiting for the owner to sign in in the browser pane).
- GDELT and Wikipedia fetches from Vercel.
- Report export end to end on the live site.

## Owner actions (optional)

- Hosted AI summaries: set `MODEL_PROVIDER=anthropic`, `CLOUD_MODEL_ENABLED=true`, `ANTHROPIC_API_KEY`, `HOSTED_MODEL_DAILY_LIMIT` in Vercel yourself. Billable.
- Bluesky / YouTube connectors need your own credentials.
- BBC / NPR RSS adapters exist but stay disabled until approved.
