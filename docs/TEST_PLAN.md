# Test plan

| Layer | Command | What it covers |
|---|---|---|
| Types | `pnpm typecheck` | Strict TypeScript across app, scripts and tests |
| Lint | `pnpm lint` | ESLint (Next core-web-vitals + TypeScript), zero warnings allowed |
| Unit + security | `pnpm test` (projects `unit`, `contracts`) | Query parsing and restricted-intent refusal; SSRF guard (private ranges, redirects, schemes, size); auth rendering; DB TLS policy; source adapter contracts against recorded fixtures (every candidate validates, hosts match manifest, no synthetic flag on live adapters) |
| Integration | `pnpm test:integration` | Against a real PostGIS database `meridian_test`: fixture counts, syndication grouping, correction history, unlocated not pinned, map/timeline count agreement, live-outage trigger, search coverage statement + idempotency, IDOR across workspaces, restricted refusal, assistant citations and injection handling, notebooks/notes/conflicts, uploads (accept, reject HTML, quarantine active content), report versions/PDF/hash, watch dedup, demo reset isolation |
| Browser journey + accessibility | `pnpm test:e2e [url] [user pass]` | Playwright (Chromium) journey: home, command center, selection, keyboard context menu, filters, search plan→run→coverage, refusal, Vision answer + citation, notebook create, add evidence, labelled note rules, report draft + MD/PDF export, alerts with dedup, simulated outage → partial search → restore, every page renders, settings reset; axe-core on every route; no horizontal overflow at 390×844 (mobile) and 1024×768 (tablet); no uncaught errors or 5xx |
| Smoke | `pnpm smoke [url]` | Health, security headers, optional sign-in and authenticated/anonymous API |
| Operations | `pnpm backup`, `pnpm restore … --yes`, `pnpm doctor` | Backup round-trip and environment diagnostics |

Release gates: all of the above pass on a clean checkout; live smoke + journey pass against the hosted URL with the owner account; results written to QA_RESULTS.md with dates and exact numbers.

Not automated (manual or out of scope): screen-reader walkthrough with VoiceOver/NVDA, performance at 10k+ records beyond `pnpm seed:large`, Safari/Firefox engines, external penetration testing.
