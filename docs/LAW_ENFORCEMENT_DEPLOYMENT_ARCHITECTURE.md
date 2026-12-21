# NEXAVRYN — Separate deployment architecture for future official law-enforcement integrations

Status: **design only. Nothing in this document is built, connected or approved.** The public NEXAVRYN deployment
(nexavryn.app) has no access to NCIC, NLETS, state CJIS message switches, DMV, criminal-history or any other restricted
system, and must never claim or imply that it does.

This document describes what a *separate* deployment would need before any agency-owned data source could be connected.
It exists so that the public product's connector framework does not have to be redesigned later, and so that nobody
mistakes the public app for that deployment.

## 1. Hard separation from the public product

| Concern | Public NEXAVRYN (today) | Agency deployment (future) |
|---|---|---|
| Owner | Individual (personal research) | A criminal-justice agency (or its contracted vendor under agency control) |
| Hosting | Vercel + Supabase (shared cloud) | Agency-approved environment meeting the current FBI CJIS Security Policy (e.g. a government cloud region or agency data centre), under a signed CJIS Security Addendum where a vendor is involved |
| Code | Same open connector framework | Fork/build pipeline with signed releases; restricted connectors live only in the agency build and are never compiled into the public app |
| Data | Public, licensed-for-reuse sources | Criminal Justice Information (CJI) plus public sources |
| Identity | One owner, password sign-in | Agency identity provider (SAML/OIDC) with advanced authentication (MFA) per CJIS policy; individual named accounts only |
| Network | Public internet | Agency-controlled network path to the state CJIS Systems Agency (CSA) message switch; encryption in transit with FIPS 140-validated modules |

No database, secret, deployment, domain or network route is shared between the two.

## 2. Authorization chain (must exist before a single query)

1. Agency sponsorship and a written intended-use statement.
2. Agreement with the state CSA (and through it, the FBI CJIS Division) authorizing the system and its terminal/ORI.
3. CJIS Security Addendum signed by every vendor person with access; fingerprint-based background checks completed.
4. Security awareness training for every user, tracked.
5. Formal audit by the CSA before go-live and on its regular cycle.

Until all five exist, the restricted connectors stay absent from the build (not merely disabled).

## 3. Role-based access

Roles are enforced server-side on every request and every connector call:

- **Agency administrator** — manages users and role assignments; cannot run queries.
- **Certified operator** — may run restricted queries for an entered *purpose code* and *case/incident number*; every query requires both.
- **Analyst** — may search public sources and view CJI results that an operator attached to a case they are assigned to.
- **Auditor** — read-only access to the audit log; cannot see query results.

Need-to-know is per case: results are scoped to the case, not to the user's whole history.

## 4. Agency-controlled credentials

- Connector credentials (ORI, terminal IDs, client certificates, switch keys) are issued by the CSA to the agency, stored in the agency's HSM/KMS, and never visible to application code or developers.
- The connector requests a short-lived signing operation per transaction; the key never leaves the HSM.
- Credentials are revocable by the agency without a code change.

## 5. Audit logging

Every restricted transaction writes an append-only record (WORM storage, retained per CSA rules) containing:
user, role, ORI/terminal, purpose code, case number, query type, normalized query fields, timestamp, response code,
number of records returned and the client device. Logs are hash-chained, exported to the agency SIEM, and reviewed by
the auditor role. Viewing a result is logged as well as running the query.

## 6. Data handling

- CJI is stored only inside the agency deployment, encrypted at rest (FIPS-validated), with retention matching the CSA's rules; no caching in browser storage.
- CJI is never sent to a hosted AI model, analytics, error reporting or any third party. A local model inside the boundary is the only permitted processing, and only if the CSA approves.
- Results keep their source response codes verbatim. A name/date-of-birth return is a *possible match* until confirmed by the record's own identifiers (and, for warrants, by the originating agency's hit confirmation process). The UI must never upgrade a possible match to a confirmed identity.
- Printing/exporting is role-limited and watermarked with user, case and time.

## 7. Connector contract (same framework, extra gates)

Restricted connectors implement the same `SourceAdapter` interface as public ones, plus:

- `requiresRole`, `requiresPurposeCode`, `requiresCaseNumber` gates checked before `request()`.
- A provider permission check against the CSA authorization record at call time.
- Per-ORI rate limiting as set by the CSA.
- Response normalization that preserves the provider's message format and codes for audit.

## 8. What the public product does instead

- Lists "Restricted law-enforcement systems" on the Providers page as **not connected and not connectable**.
- Searches only documented public or properly licensed sources, and blocks private-person lookups.
- Keeps an original interface; it does not imitate any agency terminal.
