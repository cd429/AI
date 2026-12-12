# Security overview and known limitations

This describes the controls that exist in the code today and the limits that remain.
NEXAVRYN has **no certifications** (no SOC 2, ISO 27001 or similar) and has **not been
penetration tested**. Do not claim otherwise in marketing or sales.

## Controls in place

**Uploaded code is treated as untrusted.**
- Uploaded code is never executed, built or installed. Analysis is static text matching only.
- ZIP handling (`src/engine/archive.ts`) reads the central directory itself, inflates with a hard
  byte cap (declared sizes are not trusted), and enforces limits on archive size (25 MB engine
  limit, 4 MB upload limit), total output (80 MB), file size (1 MB), entry count, path length,
  depth and a time budget.
- Rejects absolute paths, `..` traversal, drive letters, control characters and symlink entries.
- Real environment files, private keys and credential files are excluded **without being read**.
  The user sees a high-severity finding listing the file names.
- Secret-looking values in analysed text are redacted before storage (`src/engine/redact.ts`).

**Accounts and sessions**
- Passwords are hashed with scrypt. Session tokens are random, stored only as SHA-256 hashes, and
  sent in an HttpOnly, SameSite=Lax cookie (Secure in production).
- Changing a password signs out other sessions. Suspending an account deletes its sessions.
- Sign-up, sign-in, password reset, contact and export endpoints are rate limited in Postgres.

**Tenant isolation**
- Postgres row-level security on every tenant table. The app connects as a role without
  BYPASSRLS, and each transaction sets the acting user. 10 automated tests check that one
  organization cannot read or change another's data.
- Role checks (owner/admin/developer/analyst/viewer) on every server action and API route.

**Web**
- A per-request nonce Content-Security-Policy with `strict-dynamic`, HSTS, X-Frame-Options DENY,
  nosniff and a strict referrer policy (`src/proxy.ts`, `next.config.ts`).
- Same-origin checks on state-changing route handlers. Server actions use Next.js origin checks.
- Stripe webhooks are signature-verified and processed idempotently. Live Stripe keys are refused
  unless `STRIPE_ALLOW_LIVE=true` is set deliberately.
- Admin actions are written to the audit log.

**Data and AI**
- No source code is sent to any AI provider. No AI provider is called at all.
- The app never asks for or stores customer secrets, API keys or card data (Stripe hosts checkout).
- Logs do not include passwords, tokens or keys.

## Known limitations

1. **Database TLS verification.** Connections are encrypted, but the server certificate is only
   verified if `DATABASE_CA_CERT` is set. Set it to Supabase's CA certificate in production.
2. **Redaction is pattern-based.** It catches common key formats and `KEY = "value"` assignments
   but can miss unusual secrets. Excluded files are the stronger protection.
3. **No multi-factor authentication** and no social sign-in yet.
4. **No malware scanning** of uploads. Files are never executed, which limits the risk, and
   archives are not kept after analysis (only the derived blueprint is stored).
5. **Rate limits use the first `x-forwarded-for` address.** Behind Vercel this is the client IP;
   behind a different proxy it could be spoofed. Limits are per IP and per account.
6. **Scans run inside the upload request**, so very large repositories are not supported yet.
7. **Uptime monitoring is not built**, so there is no outbound URL fetching and no SSRF surface
   today. SSRF protection (block private ranges, re-check after DNS, no redirects to internal
   hosts) must be built with that feature.
8. **Email delivery is untested** against a real provider.
9. **No independent review.** Get a penetration test before handling customer data at scale.

## Reporting a vulnerability

See the responsible disclosure draft at `/legal/responsible-disclosure`. Replace its placeholder
contact address before launch.
