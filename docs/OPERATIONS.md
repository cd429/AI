# Operations

## Start, stop, restart

| Task | Local | Hosted (Vercel) |
|---|---|---|
| Start everything | `pnpm dev` (or `pnpm build && pnpm start`) | Always on |
| Stop | Ctrl+C; `docker compose stop db` | Vercel → Settings → pause project |
| Restart worker only | stop the `pnpm worker` process and run it again | n/a: daily cron runs `tick()` |
| Health | `pnpm doctor`; `GET /api/health` | `GET https://nexavryn.app/api/health` |

`/api/health` is public and returns only `{status, db}`. Database failures are logged server-side with the error code and no connection string.

## Backups and restore

```bash
pnpm backup                                  # data/backups/meridian-<time>.dump (mode 600)
pnpm restore data/backups/<file>.dump --yes  # replaces local data
pnpm doctor                                  # verify afterwards
```

Verified during the build: `pnpm backup` (96 KB dump) then `pnpm restore … --yes` over the local database kept all 13 training records and `pnpm doctor` passed (see QA_RESULTS.md). Hosted: use Supabase backups or `pg_dump` with the hosted connection string.

## Training scenario

`pnpm demo:reset` (or Settings → Reset training scenario) deletes notebooks, reports, alerts, searches and saved items in the training workspace only and re-seeds the fixtures. It never touches the public-research workspace.

## Retention and deletion

`RETENTION_DAYS` (default 30) bounds connector runs, searches and cached source records in the public-research workspace; the worker tick deletes older rows. Training data is not aged out. Deleting a notebook requires typing its title and removes its items, notes, attachments (bytes included) and notebook-scoped links.

## Pause external collection

Three independent switches, any one stops all network collection:
1. `EXTERNAL_COLLECTION_ENABLED=false` (global kill switch; the hosted site runs with this).
2. Sources page → *Pause all collection*.
3. Disable an individual source.

## Source failure triage

Sources page shows status per source: Current, Recent, Stale, Degraded, Error, Rate limited, Needs approval, Needs key, Unsupported. Check `last_error_msg` there first. Rate-limited sources back off automatically (`next_eligible_at`); repeated failures increase `consecutive_failures` and lengthen the delay. Never work around a provider's rate limit or terms.

## Stuck queue

Jobs whose lease expired are reclaimed automatically on the next tick. To inspect: `SELECT id, type, status, attempts, error FROM jobs WHERE status IN ('running','failed','dead') ORDER BY updated_at DESC;`. Dead jobs (attempts exhausted) stay for inspection; re-enqueue by setting `status='queued', attempts=0, run_after=now()`.

## Credentials

Never commit `.env`. Rotate as described in DEPLOYMENT.md. Optional provider keys live only in `.env` (local) or Vercel env (hosted) and are shown in the UI only as configured/not configured.

## Network isolation and privacy

Locally the database binds to 127.0.0.1 and the app to 127.0.0.1:4710. Any non-loopback bind forces `AUTH_REQUIRED`. Outbound requests go only through the SSRF-guarded client to hosts listed in each source manifest; private and link-local addresses are refused after DNS resolution.

## Resources

Local: PostGIS container ≈ 150–300 MB RAM idle; web app ≈ 300 MB; worker ≈ 120 MB. Disk grows with retained records (a few KB each) and attachments (≤ `UPLOAD_MAX_BYTES` each, capped by `STORAGE_QUOTA_MB`).

## Rollback

Code: `git checkout <previous commit>` then `pnpm build && pnpm start`; hosted: promote the previous Vercel deployment. Data: restore the backup taken before the change.

## Local vs remote

The local install keeps everything on your machine. The hosted copy uses a managed database and serverless functions; it needs its own credentials (it cannot reuse your local database or local model) and it does not collect continuously.
