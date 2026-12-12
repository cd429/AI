# Engines

All engines in `src/engine/` are pure, deterministic TypeScript with no network or AI calls.
Same input always gives the same output, which is what makes changes and risks reproducible.

| Engine | File | What it does |
|---|---|---|
| Safe archive | `archive.ts` | Bounded ZIP extraction; rejects traversal, symlinks, bombs; skips sensitive files unread |
| Detection | `catalog.ts`, `detectors.ts` | Matches dependencies, config files and imports against a catalog of known technologies |
| Blueprint | `blueprint.ts` | Builds the structured snapshot: stack, services, env var names, tables, routes, deploy/CI, docs |
| Redaction | `redact.ts` | Replaces secret-looking values before anything is stored |
| Graph | `graph.ts` | Turns a blueprint into architecture nodes and edges with automatic layout |
| Delta | `delta.ts` | Compares two blueprints and emits evidence-backed changes |
| Risk | `risk.ts` | Evaluates risk rules over the blueprint, changes and ownership records |
| Context | `context.ts` | Renders the AI context package (Markdown or JSON) by section |
| Recovery | `recovery.ts` | Builds recovery documentation as Markdown, JSON and printable HTML |
| Report | `report.ts` | Change report as Markdown or JSON |
| Cost | `cost.ts` | Monthly cost simulation with visible formulas and scenarios |

## Change rules (26)

| Rule | Severity | Meaning |
|---|---|---|
| `dep.added` | low | A direct dependency was added. |
| `dep.removed` | low | A direct dependency was removed. |
| `dep.major` | moderate | A dependency's declared major version changed. |
| `dep.minor` | low | A dependency's declared minor version changed. |
| `dep.patch` | informational | A dependency's declared patch version or range changed. |
| `service.added` | moderate | A new external service integration appeared. New accounts, credentials, costs and data flows may be involved. |
| `service.removed` | moderate | An external service integration disappeared. Confirm it is no longer needed in production. |
| `tech.added` | informational | A technology (library, framework, tool) was detected for the first time. |
| `tech.removed` | low | A previously detected technology is no longer detected. |
| `auth.changed` | high | An authentication-related technology was added or removed. |
| `billing.changed` | high | A payment or billing technology was added or removed. |
| `env.added` | moderate | A new environment variable name is required. Deployments will need it configured. |
| `env.removed` | low | An environment variable name is no longer referenced or documented. |
| `db.table_added` | low | A database table definition was added. |
| `db.table_removed` | high | A database table definition was removed. Production data could be affected if the removal is migrated. |
| `db.table_changed` | moderate | A table's column definitions changed. |
| `route.api_added` | low | An API route was added (new externally reachable surface). |
| `route.api_removed` | moderate | An API route was removed. Existing clients or webhooks may depend on it. |
| `route.page_added` | informational | A page route was added. |
| `route.page_removed` | low | A page route was removed. |
| `deploy.config_changed` | moderate | Deployment or hosting configuration changed. |
| `deploy.config_added` | moderate | A deployment or hosting configuration file was added. |
| `deploy.config_removed` | moderate | A deployment or hosting configuration file was removed. |
| `ci.changed` | low | A CI/CD workflow was added, removed or modified. |
| `docs.changed` | informational | Operational documentation changed. |
| `security.sensitive_file` | critical | A potentially sensitive file (for example a real .env file or private key) appeared in the imported snapshot. It was excluded and not read, but its presence in the source tree should be reviewed. |

Each rule has a fixed severity, and every change lists the files that prove it.

## Risk rules (14)

| Rule | Meaning |
|---|---|
| `env.undocumented` | Environment variables referenced in code but not documented in an example file. |
| `docs.no_deployment` | No deployment documentation found. |
| `docs.no_recovery` | No documented recovery procedure. |
| `docs.no_backup` | No documented backup strategy. |
| `deps.no_lockfile` | No package lockfile, so installs are not reproducible. |
| `owner.missing` | No application owner recorded. |
| `services.no_owner` | External services without a recorded account owner. |
| `changes.unreviewed` | Infrastructure changes of moderate severity or higher have not been reviewed. |
| `db.tables_removed` | Database table definitions were removed in the latest snapshot. |
| `auth.removed` | Authentication-related dependencies were removed in the latest snapshot. |
| `docs.outdated` | Infrastructure changed but operational documentation did not. |
| `import.sensitive_files` | Potentially sensitive files were included in the imported archive. |
| `env.public_secret` | A browser-exposed environment variable name looks like a secret. |
| `docs.no_readme` | No README found. |

Each finding is classified as a confirmed finding, a potential risk, or missing information, and carries file evidence where there is any. Users can mark findings accepted, dismissed or resolved, and add manual risks.
