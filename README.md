# NEXAVRYN

**AI builds it. We keep you in control.**

NEXAVRYN is a Software Operations Intelligence platform: it analyses a software
repository and maintains its blueprint, architecture map, change history,
operational risks, AI coding context and recovery documentation. It runs without
any paid AI service and never executes uploaded code.

| Document | What it covers |
|---|---|
| `DEVELOPMENT_STATUS.md` | What works, feature matrix, test results, known issues, blockers |
| `FOUNDER_CHECKLIST.md` | Accounts, credentials and approvals needed to launch |
| `GO_LIVE.md` | Go live using only web dashboards (no terminal) |
| `DEPLOYMENT.md` | Step-by-step deployment, local setup, monthly cost estimate |
| `ARCHITECTURE.md` | How the system is built |
| `docs/ENGINES.md` | Analysis engines, change rules and risk rules |
| `SECURITY.md` | Security controls and known limitations |
| `ROADMAP.md` | Commercial launch roadmap |

## Quick start (local)

```bash
cp .env.example .env.local   # fill in a local Postgres URL
npm install
npm run db:migrate
npm run dev                  # http://localhost:3000
```

Full instructions: `DEPLOYMENT.md`, section "Running locally".
