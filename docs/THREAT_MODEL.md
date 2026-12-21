# Threat model

Assets: the owner's account and notebooks, the integrity of evidence (what a record said and when), source credentials, the hosted database, and third parties' privacy.

| Threat | Vector | Mitigation | Residual |
|---|---|---|---|
| Account takeover | Password guessing | scrypt, 8-failure lockout, per-IP limit, long generated passphrase | No 2FA |
| Session theft | XSS, cookie leakage | HttpOnly SameSite=Strict cookies, strict CSP (no third-party script), React escaping, no `dangerouslySetInnerHTML` for source text | `'unsafe-inline'` styles/scripts allowed for Next bootstrapping |
| CSRF | Cross-site form/fetch | Double-submit token + Origin check | — |
| IDOR / cross-workspace reads | Guessing IDs | Workspace from server context in every query; tests | — |
| SSRF | Malicious source URL, redirects, DNS rebinding | Host allowlist per manifest, https only, resolved-IP private-range check, redirect re-validation, size/time caps | New adapters must declare hosts |
| Prompt injection | Text inside a source record | Records are data; assistant never executes instructions, citations validated; fixture `rec_cgg2cp2e288q` tests it | A future local model could be steered in wording, not in citations |
| Poisoned / false reports | Bad sources, retracted posts, syndication | Claims list support and conflicts; retracted excluded; syndicated copies not independent; states shown, not hidden | Judgment remains with the owner |
| Misuse for surveillance | Asking to locate/track people | Restricted-intent refusal; no people search; no face/voice ID; no dossiers | Determined misuse outside the tool |
| Rights violations | Over-collection, storing full text | Per-source rights flags; excerpts only where allowed; no login/paywall scraping | Terms change; recheck before enabling |
| Secret exposure | Logs, repo, client bundle | Secrets only in env; DB errors logged without URL; `.env` ignored | Hosted secrets passed through the build tooling once (rotate if needed) |
| Database exposure (hosted) | Supabase anon key / Data API | Private schema not exposed, no anon grants, dedicated role | Project-level keys still exist for the project |
| Upload abuse | HTML/script files, huge files | Allowlist, size cap, active content quarantined, stored as bytes, never served inline as HTML | — |
| Denial of service | Expensive searches | Daily query cap, result caps, statement timeout 15 s | Serverless scale limits |
