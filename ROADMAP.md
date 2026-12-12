# Commercial launch roadmap

Proposed order of work after the prototype. Timings are estimates, not commitments.

## Phase 1: Private beta (weeks 1–2)

- Deploy to Vercel + Supabase on your domain (needs your accounts and approval).
- Run a Stripe test-mode purchase end to end; test real email delivery.
- Set `DATABASE_CA_CERT`; finish legal drafts with a lawyer.
- Invite 5–10 founders who build with AI tools. Watch the Founder console and support inbox.
- Fix what they hit first; measure how many complete a first scan.

## Phase 2: Continuous monitoring (weeks 3–6)

- GitHub App: connect a repo once and re-scan on every push (removes the 4 MB ZIP limit).
- Background job queue for scans, with retries shown in the Founder console.
- Email digests of new changes and risks.
- Multi-factor authentication.

## Phase 3: Public launch (weeks 6–8)

- Switch Stripe to live mode (your approval required).
- Public launch on the marketing site; publish the changelog.
- Basic product analytics that do not collect source code.

## Phase 4: Operations depth (months 3–6)

- Uptime monitoring and alerts, built with SSRF protection.
- More detectors (Python, Go, mobile) and integrations listed as "Planned".
- Optional AI summaries that the customer turns on, sending only redacted metadata by default.
- Agency features: client workspaces and white-label recovery reports.
- Independent penetration test before courting larger customers.
