# MERIDIAN

A local-first, map-centred personal intelligence environment. It shows what public sources actually say, where and when, with every claim tied to its source, corrections and syndicated copies kept visible, and an honest statement of what each search did and did not cover.

It runs with **no API keys**: the first launch opens a fictional training scenario ("Harbor County") so every feature can be exercised without touching real data.

## 3-minute quickstart

Prerequisites (one-time):

| Need | Version | Get it |
|---|---|---|
| Node.js | 22 or newer | https://nodejs.org/ |
| pnpm | 10 or newer | `corepack enable` (ships with Node) |
| Docker | Desktop or Engine, running | https://docs.docker.com/get-docker/ |

```bash
pnpm bootstrap     # checks prerequisites, writes .env with a generated secret, starts PostGIS, migrates, seeds the demo (≈2 min first time)
pnpm dev           # web app + worker at http://127.0.0.1:4710
```

Open http://127.0.0.1:4710 and press **Launch workspace**. No key, account or model is needed for the demo; the assistant is deterministic and cites its sources.

## Everyday commands

| Command | What it does |
|---|---|
| `pnpm dev` | Database, migrations, web app and worker together |
| `pnpm build && pnpm start` | Production build and start (web + worker) |
| `pnpm doctor` | Checks configuration, database, migrations, owner sign-in and worker heartbeat |
| `pnpm smoke [url]` | HTTP smoke test (health, headers; sign-in when `MERIDIAN_SMOKE_USER`/`_PASS` set) |
| `pnpm test` | Unit, security and source-contract tests |
| `pnpm test:integration` | Database integration tests (uses a separate `meridian_test` database) |
| `pnpm test:e2e [url] [user pass]` | Browser journey + axe accessibility scan on every route, desktop/tablet/mobile |
| `pnpm demo:reset` | Restores the training scenario (training workspace only) |
| `pnpm backup` / `pnpm restore <file> --yes` | Database backup / restore |
| `pnpm seed:large [n]` | Adds n fictional records for performance testing (removed by `demo:reset`) |

To set the owner sign-in (needed for public-research mode or any non-loopback access):

```bash
OWNER_USERNAME=you OWNER_PASSWORD='a long passphrase' pnpm tsx scripts/set-owner.ts
```

There is no sign-up. One owner account, sign-in only.

## Optional

- **Live public sources** (USGS, NWS, GDACS, EONET, CISA KEV, NHC, State Dept, WHO, NOAA SWPC, EMSC, GDELT): sign in, switch to *Public research*, approve each source on the Sources page, and set `EXTERNAL_COLLECTION_ENABLED=true`. Each source's rights and limits are in `docs/SOURCE_RIGHTS.md`.
- **Keys** (NASA FIRMS, ReliefWeb app name, YouTube, X): optional; adapters show *Needs key* until set.
- **Local model** (Ollama): set `MODEL_PROVIDER=local` and `LOCAL_MODEL_NAME`. Without it the assistant stays deterministic. Cloud models are off.

## Documentation

Start with `docs/USER_GUIDE.md`. Operations: `docs/OPERATIONS.md`. Hosting: `docs/DEPLOYMENT.md`. Test evidence: `docs/QA_RESULTS.md`. Full index in `docs/`.

## Limits, stated plainly

MERIDIAN only knows what its connected sources publish. A search can never prove something did not happen outside its listed coverage, and every coverage view says so. It does not locate, profile or track private people, and it is not a certified system for any agency or evidentiary use.
