# Deployment

## What is deployed (2026-12-21)

| Piece | Where | Notes |
|---|---|---|
| Web app | Vercel project `nexavryn` (team shiftzulucom), production | Built from branch `meridian` of `cd429/AI`; `main` of that repo is untouched and still holds the previous app |
| Domains | `nexavryn.app` (apex) and `www.nexavryn.app` (308 → apex) | Cloudflare DNS, both CNAME → Vercel, DNS only (not proxied) |
| Database | Supabase project `sentinel-test` (`grwptauinoywzddhoopb`), schema `meridian` | Owner approved overwriting the old Sentinel tables. Schema is owned by role `meridian_app`; it is not in the Supabase Data API's exposed schemas, so the anon/authenticated keys cannot read it |
| Connection | Supavisor session pooler, port 5432, TLS verified against public roots + Supabase Root 2021 CA | `sslmode` in the URL is ignored; remote hosts always verify certificates (`src/lib/db.ts`) |
| Background work | Daily Vercel cron → `/api/internal/tick` (Bearer `CRON_SECRET`) | No resident worker on Vercel |

Hosted settings (Vercel env, production): `AUTH_REQUIRED=true`, `APP_MODE=demo`, `EXTERNAL_COLLECTION_ENABLED=false`, `WORKER_ENABLED=false`, `APP_BASE_URL=https://nexavryn.app`, `DISPLAY_TIMEZONE=America/New_York`; secrets `DATABASE_URL`, `SESSION_SECRET`, `CRON_SECRET` are stored as Vercel *sensitive* variables and are not in the repository.

## Why the hosted copy is limited on purpose

- **Sign-in required for everything** except `/api/health`. There is no sign-up path; one owner account.
- **Synthetic by default.** The training scenario is fictional. The private public-research workspace exists but external collection is switched off: a serverless host has no free persistent process to poll sources, and each source's rights must be confirmed first (SOURCE_RIGHTS.md).
- **No local model.** A serverless function cannot reach Ollama on your own computer. The assistant stays deterministic, with validated citations.

## Redeploy

1. Push to `meridian` on `cd429/AI` (creates a preview), or
2. Production: Vercel → Deployments → promote, or create a production deployment from the `meridian` ref.

Pushes to `main` of `cd429/AI` will deploy the **old** app to production, because the project's production branch is still `main`. To make Meridian permanent, either set the project's production branch to `meridian` (Vercel → Settings → Git) or move Meridian into its own repository and connect it.

## Schema changes

Migrations live in `db/migrations`. Locally `pnpm db:migrate` applies them. On Supabase they were applied as role `meridian_app` with the same file checksums recorded in `meridian.schema_migrations`, so `scripts/migrate.ts` run against the hosted database recognises them. Dry-run a new migration against a local copy first (`pnpm backup` → restore into a scratch database → migrate).

## Smoke and rollback

```bash
MERIDIAN_SMOKE_USER=connor MERIDIAN_SMOKE_PASS='…' pnpm smoke https://nexavryn.app
pnpm test:e2e https://nexavryn.app connor '…'
```

Rollback: Vercel → Deployments → previous ready deployment → *Promote to production* (instant). Database rollback: Supabase point-in-time or a `pg_dump` taken before the change.

## Rotating secrets

- Owner password: `OWNER_USERNAME=connor OWNER_PASSWORD='…' DATABASE_URL='<hosted url>' pnpm tsx scripts/set-owner.ts` (signs out all sessions), or update `meridian.users.password_hash` with a scrypt hash produced locally.
- Database password: `ALTER ROLE meridian_app PASSWORD '…'` in the Supabase SQL editor, then update `DATABASE_URL` in Vercel and redeploy.
- `SESSION_SECRET` / `CRON_SECRET`: replace in Vercel and redeploy; existing sessions end.

## Cost

Vercel and Supabase plans in use were already in place; this deployment adds no paid resources. Check current pricing at https://vercel.com/pricing and https://supabase.com/pricing before enabling continuous collection or larger usage.
