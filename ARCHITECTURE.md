# Architecture

## Stack

- **Next.js 16 App Router** (React 19, TypeScript strict, Tailwind 4). Middleware is `src/proxy.ts`.
- **Postgres** (Supabase in production, any Postgres 15+ locally) through `pg`. No ORM.
- **Self-built auth** on Postgres, so the whole product runs and tests locally with no external account.
- **Stripe** (test mode) for billing, **Resend** for email (optional; logs email when absent).
- No AI provider. The engines are deterministic.

## Layout

```
db/migrations/        SQL schema, RLS policies and helper functions
demo/                 Synthetic SHIFTZULU snapshots (labeled synthetic)
scripts/              migrate, grant-admin, demo build, screenshots
src/engine/           Pure analysis engines (no I/O, fully unit-tested)
src/lib/              db, auth, authz, billing, email, rate limiting, data access
src/config/plans.ts   The single source of truth for plans and entitlements
src/content/          Marketing copy, docs, blog, legal drafts
src/app/(marketing)/  Public site
src/app/(auth)/       Sign-up, sign-in, verification, password reset
src/app/(app)/app/    Signed-in product
src/app/admin/        Founder console (platform admins only)
src/app/api/          Upload, exports, billing, Stripe webhook, health, demo exports
tests/unit|db|e2e/    Vitest unit, Postgres RLS, Playwright end-to-end
```

## How a scan works

1. The user uploads a ZIP (`POST /api/applications/:id/snapshots`), limited to 4 MB.
2. `archive.ts` extracts it safely in memory; sensitive files are skipped unread.
3. `blueprint.ts` runs the detectors (`catalog.ts`, `detectors.ts`) to build a structured
   blueprint: technologies, services, dependencies, env var names, database tables, routes,
   deployment and CI config, docs. Values are redacted (`redact.ts`).
4. The blueprint is stored as a snapshot. The archive itself is discarded.
5. `delta.ts` compares it with the previous snapshot and stores evidence-backed changes.
6. `risk.ts` evaluates rules over the blueprint, changes and ownership records.
7. Pages and exports read stored data: `graph.ts` (map), `context.ts` (AI context),
   `recovery.ts` (recovery package), `report.ts` (change report), `cost.ts` (simulator).

The public demo (`src/lib/demo.ts`) runs the same engines over the synthetic snapshots.

## Data access and isolation

- The app connects as `nexavryn_app`, which cannot bypass RLS.
- `withUser(userId, fn)` opens a transaction and sets `app.user_id`; policies call
  `app_is_member()` / `app_has_org_role()`. `withSystem(fn)` is used only for auth, webhooks and
  admin tasks.
- One transaction uses one connection: run queries sequentially inside it.
- Authorization: `requireOrg()` / `can(role, permission)` / `hasFeature(ctx, feature)` in `src/lib/authz.ts`.

## Plans and billing

`src/config/plans.ts` defines Free $0, Founder $19, Professional $49, Business $149, Agency $299
and Enterprise (custom) with limits and features. Pages, APIs and the Stripe webhook all read it.
`billingStatus()` is `disabled` (no keys, labeled dev mode), `test`, or `live` (refused unless
`STRIPE_ALLOW_LIVE=true`).
