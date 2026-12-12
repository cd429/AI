export interface Doc { slug: string; title: string; summary: string; body: string }

export const DOCS: Doc[] = [
  { slug: "getting-started", title: "Getting started", summary: "Create an account, add an application and run your first analysis.", body: `1. **Create an account** at [/register](/register). You get a personal workspace on the Free plan.
2. **Add an application.** Give it a name and, optionally, its production URL, repository URL and owner.
3. **Upload a ZIP** of the repository on the application's Overview tab. Analysis takes a few seconds.
4. **Explore** the Blueprint, Architecture, Risks and Context & Recovery tabs.
5. **Upload again** after you change your code to see exactly what changed on the Changes tab.

Want to look around first? Use **Try the demo** inside the app, or the public [live demo](/demo).` },
  { slug: "preparing-a-zip", title: "Preparing a ZIP", summary: "How to download your repository and what is included or skipped.", body: `**From GitHub:** open the repository, click **Code → Download ZIP**.

**From your computer:** zip the project folder. You don't need to remove \`node_modules\`; it is skipped automatically, but leaving it out keeps the file under the 4 MB limit.

**Limits:** 4 MB upload, 10,000 files, 1 MB per file and 80 MB decompressed.

**Skipped automatically:** \`node_modules\`, \`.git\`, build output (\`.next\`, \`dist\`, …), binary files, and sensitive files such as \`.env\`, \`.env.local\`, private keys and credential files. Sensitive files are **not read**; you'll see a finding telling you they were present.

**Not supported:** encrypted ZIPs, ZIP64 archives and symbolic links.` },
  { slug: "blueprint", title: "Reading the blueprint", summary: "What the blueprint contains and what confirmed and inferred mean.", body: `The blueprint is a structured description of your repository: technologies, dependencies, environment variable names, database tables, routes, deployment configuration and documentation.

Every finding shows **evidence**: the file (and line, where possible) it came from.

- **Confirmed** means the repository declares or configures it (for example, a dependency in \`package.json\`).
- **Inferred** means indirect evidence (for example, a Postgres database inferred from Supabase usage).

Neither proves a service is deployed or running. You can mark any finding as correct or incorrect; your review is kept separately from the automated result.` },
  { slug: "change-intelligence", title: "Change intelligence", summary: "How snapshots are compared and how severity is decided.", body: `Each upload creates a numbered snapshot. Consecutive snapshots are compared automatically; you can compare any two on the Changes tab.

Severity comes from a fixed rule table, for example:

| Change | Severity |
| --- | --- |
| Sensitive file appeared | critical |
| Authentication or billing provider changed, table removed | high |
| Major dependency upgrade, new service, new environment variable, deployment config changed | moderate |
| Dependency added or removed, minor upgrade, CI changed | low |
| Patch upgrade, docs changed | informational |

A detected change is not a vulnerability or an incident. Mark changes as acknowledged or reviewed and add a note for your team.` },
  { slug: "risk-register", title: "Risk register", summary: "The checks NEXAVRYN runs and how to manage findings.", body: `Risks are re-evaluated on every import and whenever you update application details or ownership. Checks include undocumented environment variables, secret-looking public variables, missing README / deployment / recovery / backup documentation, missing lockfile, missing application or service owners, sensitive files in the import, removed tables, removed authentication and unreviewed significant changes.

For each risk you can **accept**, **dismiss** or **resolve** it with a reason, or report your own. Risks that stop triggering are resolved automatically.

This is an operational checklist. It is **not** a vulnerability scan or penetration test.` },
  { slug: "context-packages", title: "AI context packages", summary: "Generate CLAUDE.md or AGENTS.md for AI coding assistants.", body: `On **Context & Recovery**, choose the sections and a format (CLAUDE.md, AGENTS.md, Markdown or JSON) and download. Add your own rules under **Founder instructions** in application settings; they're included at the top.

The package is generated from the stored blueprint only. It never contains source code or secret values. Review it before committing, and don't overwrite an existing CLAUDE.md without comparing the two.` },
  { slug: "recovery-packages", title: "Recovery packages", summary: "What a recovery package includes and what the statuses mean.", body: `A recovery package documents services and owners, repository and deployment details, environment variable names, database structure and nine recovery scenarios (hosting loss, database restore, developer departure and more).

Each scenario has a status:

- **Tested** — a recovery test date is recorded for a related service.
- **User-confirmed** — you've entered recovery notes.
- **Documented** — the repository's docs mention it.
- **Missing** — no information.

Fill in account owners and recovery notes on the Blueprint tab under **Operational ownership**. Available on Founder plans and above.` },
  { slug: "cost-planner", title: "Cost planner", summary: "Model your unit economics.", body: `Enter customers, price, AI usage and infrastructure costs to see MRR, margin, profit, break-even point and growth scenarios from 100 to 100,000 customers. All formulas are shown under **Formulas used**. Figures are estimates from your assumptions, not provider quotes. Your inputs are saved only in your browser.` },
  { slug: "teams-and-roles", title: "Teams and roles", summary: "Invite teammates and control what they can do.", body: `Create a team organization in **Settings**, then invite people by email.

| Role | Can |
| --- | --- |
| Owner | Everything, including billing |
| Admin | Manage members, applications and settings |
| Developer | Create applications, import snapshots, edit ownership |
| Analyst | Review changes and risks, export |
| Viewer | Read and export |

Permissions are enforced on the server and again by the database.` },
  { slug: "data-and-privacy", title: "Your data", summary: "Export or delete your data.", body: `**Export:** Settings → Your data → Download my data gives you a JSON file with your profile and your organizations' applications, snapshots, changes and risks.

**Delete:** Settings → Your data → Delete account. Organizations where you're the only member are deleted with your account. See [Security](/security) for how uploads are handled.` },
];

export const getDoc = (slug: string) => DOCS.find((d) => d.slug === slug);
