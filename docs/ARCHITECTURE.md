# Architecture

## Shape

```
Browser (Next.js App Router, React 19, MapLibre globe)
   │  same-origin fetch, CSRF double-submit, HttpOnly session cookie
   ▼
Next.js route handlers (src/app/api/**)  ──►  domain modules (src/modules/**)
   │                                             │
   │                                             ▼
   │                                   PostgreSQL + PostGIS + pg_trgm
   ▼                                             ▲
Worker (worker/index.ts) ── jobs table (SKIP LOCKED leases) ┘
   └─► source adapters (src/modules/sources/adapters) ─► SSRF-guarded HTTP client ─► approved public hosts only
```

- **One database, two workspaces.** `ws_demo` (synthetic, fictional) and `ws_live` (personal public research). A database trigger rejects synthetic records in the live workspace and the reverse, and another rejects simulated outages outside the demo workspace.
- **Mode** comes from the `meridian_mode` cookie. Public-research mode requires an owner session. Every query is scoped by `workspace_id` taken from the server-side context, never from the request body (IDOR tests cover this).
- **Durable jobs.** The `jobs` table holds polling and live search fetches with leases, attempts and idempotency keys. `tick()` claims work with `FOR UPDATE SKIP LOCKED`. The same function runs in the local worker loop and behind `/api/internal/tick` (Bearer `CRON_SECRET`) for hosts without a long-running process.
- **Evidence model.** `source_records` (with `source_versions` history) → `events` via `event_evidence` roles (supports, disputes, corrects, duplicate, context, retracted) → `claims` that list supporting and conflicting record IDs. Syndicated copies share a `syndication_group` and are never counted as independent corroboration.
- **Search** is plan → preview → run. The plan names sources, eligibility and scope; the run snapshots coverage per source in `search_source_outcomes`; results are deduplicated by syndication group. Restricted intents (private-person location, tracking, dossiers) are refused before any query runs.
- **Assistant** is deterministic by default: it retrieves within the run snapshot, composes "known / reported / disputed / unknown" sections from claims, and validates every citation against the snapshot. Content from sources is treated as data; prompt-injection text in a record is quoted, never executed.
- **Reports** are versioned JSON with a source-version map; exports (MD, HTML, PDF via pdfkit, JSON, CSV) record a SHA-256 in `exports`.
- **Attachments** are stored in the database (`attachment_blobs`), size- and type-limited, active content quarantined.

## Front end

- `src/components/Shell.tsx`: top bar, rail, command palette (Ctrl+K), G-key navigation, mode switch.
- `src/components/map/MapView.tsx`: MapLibre globe with local Natural Earth layers, clustering, areas, selection halo, context menu by right-click, long-press or Shift+F10.
- `src/components/search/machine.ts`: reducer state machine for search (idle/planning/planned/running/partial/complete/cancelled/failed/empty/refused) with stale-request guards.
- Design tokens in `src/styles/tokens.css` (dark, light, high contrast); reduced motion honoured everywhere, with a static homepage story when motion is reduced.

## Local vs hosted

Local: Docker PostGIS on 127.0.0.1, worker process, optional local model. Hosted (Vercel + Supabase, see DEPLOYMENT.md): same code; serverless functions with a small pool, a daily cron tick instead of a resident worker, external collection off, synthetic training data plus the owner's private workspace. A serverless host cannot reach a model on your own machine, and it does not collect continuously for free; both are deliberate limits of the hosted preview.
