# Adding a data provider

Providers are server-side adapter modules. The core applies the same pipeline to every adapter, so adding one
does not change search, results, the Data Sources page or governance.

1. Create `src/modules/sources/adapters/<provider>.ts` exporting a `SourceAdapter`:
   - `manifest` — id, name, `integration` class, category, documented `hosts` (the only hosts it may contact),
     `access` (`open`, `free-key`, `licensed`, …), `credentialNames` (env var names, never values), rights,
     `approvedUse` (permitted purposes), `rateLimit`, `costPerSearch`, capabilities and `cannot`.
   - `request(ctx)` — builds one bounded request from validated search terms (`cleanTerms`) or an exact identifier.
   - `normalize(body)` — maps the response through `collect()`, which validates every record and quarantines bad ones.
2. Append it to `PROVIDER_ADAPTERS` in `src/modules/sources/providers/index.ts`.
3. Credentials go in Vercel environment variables by the owner; the adapter shows **Not Connected** until they exist.
4. An administrator approves and enables it on the Data Sources page (recorded in the audit log).

What the core does for every adapter: provider allow-listed hosts and private-address blocking (`safeFetch`),
size/time limits, provider-specific spacing (`MIN_INTERVAL_SEC`), backoff on 429/503, permission and
purpose checks, parallel execution per search, normalization validation, de-duplication by external id and
content hash, source attribution, retrieval timestamps, versioning and audit logging.

Never: screen-scrape a portal, solve CAPTCHAs, share logins, evade rate limits, or ingest records without the
provider's authorization. Restricted agency systems belong only in the separate deployment described in
`LAW_ENFORCEMENT_DEPLOYMENT_ARCHITECTURE.md`.
