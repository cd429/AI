// NX Continuity: recovery package generation.
// A recovery package documents what exists and what is missing. It never
// claims that an application is recoverable just because documentation exists.

import type { RiskRecord } from "./risk";
import type { Blueprint } from "./types";

export type ProcedureStatus = "tested" | "user_confirmed" | "documented" | "missing";

export interface OwnershipInfo {
  serviceKey: string;
  accountOwner: string | null;
  responsiblePerson: string | null;
  dashboardUrl: string | null;
  billingResponsibility: string | null;
  renewalDate: string | null;
  supportContact: string | null;
  recoveryNotes: string | null;
  recoveryTestedAt: string | null;
}

export interface RecoveryInput {
  application: { name: string; description: string; productionUrl: string | null; repositoryUrl: string | null; primaryBranch: string; ownerName: string | null };
  snapshot: { id: string; label: string; createdAt: string };
  blueprint: Blueprint;
  ownership: OwnershipInfo[];
  risks: RiskRecord[];
  generatedAt?: Date;
}

export const RECOVERY_SCENARIOS = [
  { id: "hosting_loss", title: "Hosting provider account loss", categories: ["hosting"] },
  { id: "database_restore", title: "Database restoration", categories: ["database"] },
  { id: "repository_recovery", title: "Repository recovery", categories: [] },
  { id: "deployment_failure", title: "Deployment failure", categories: ["hosting", "ci_cd"] },
  { id: "auth_migration", title: "Authentication service migration", categories: ["auth"] },
  { id: "payment_migration", title: "Payment service migration", categories: ["payments"] },
  { id: "developer_departure", title: "Developer departure", categories: [] },
  { id: "acquisition", title: "Business acquisition / handover", categories: [] },
  { id: "ai_context_loss", title: "AI coding context loss", categories: [] },
] as const;

const MISSING = "⚠ Founder input required";

export function buildRecoveryData(input: RecoveryInput) {
  const b = input.blueprint;
  const owners = new Map(input.ownership.map((o) => [o.serviceKey, o]));
  const services = b.technologies
    .filter((t) => ["hosting", "database", "auth", "payments", "email", "ai_provider", "storage", "background_jobs", "monitoring", "external_api", "cache", "ci_cd"].includes(t.category))
    .map((t) => {
      const o = owners.get(t.technology);
      const status: ProcedureStatus = o?.recoveryTestedAt ? "tested" : o?.recoveryNotes?.trim() ? "user_confirmed" : "missing";
      return {
        key: t.technology,
        name: t.name,
        category: t.category,
        classification: t.classification,
        evidence: t.evidence[0]?.path ?? null,
        accountOwner: o?.accountOwner ?? null,
        responsiblePerson: o?.responsiblePerson ?? null,
        dashboardUrl: o?.dashboardUrl ?? null,
        billingResponsibility: o?.billingResponsibility ?? null,
        renewalDate: o?.renewalDate ?? null,
        supportContact: o?.supportContact ?? null,
        recoveryNotes: o?.recoveryNotes ?? null,
        recoveryTestedAt: o?.recoveryTestedAt ?? null,
        procedureStatus: status,
      };
    });

  const docsMention = (k: "deployment" | "recovery" | "backup") => b.docs.filter((d) => d.mentions[k]).map((d) => d.path);
  const migrateScripts = b.scripts.filter((s) => /migrat|db:|prisma|drizzle|supabase/i.test(s.name + s.command));
  const deployScripts = b.scripts.filter((s) => /^(build|start|deploy|vercel|release)/i.test(s.name));

  const scenarios = RECOVERY_SCENARIOS.map((sc) => {
    const related = services.filter((s) => (sc.categories as readonly string[]).includes(s.category));
    let status: ProcedureStatus;
    if (sc.id === "repository_recovery") status = input.application.repositoryUrl ? "documented" : "missing";
    else if (sc.id === "ai_context_loss") status = b.docs.some((d) => d.kind === "claude" || d.kind === "agents") ? "documented" : "missing";
    else if (sc.id === "developer_departure" || sc.id === "acquisition") status = b.docs.some((d) => d.kind === "readme") && services.every((s) => s.accountOwner) ? "documented" : "missing";
    else if (sc.id === "database_restore") status = related.some((r) => r.procedureStatus === "tested") ? "tested" : related.some((r) => r.procedureStatus === "user_confirmed") ? "user_confirmed" : docsMention("backup").length || docsMention("recovery").length ? "documented" : "missing";
    else if (related.length === 0) status = "missing";
    else status = related.some((r) => r.procedureStatus === "tested") ? "tested" : related.every((r) => r.procedureStatus !== "missing") ? "user_confirmed" : docsMention("recovery").length ? "documented" : "missing";
    return { id: sc.id, title: sc.title, status, relatedServices: related.map((r) => r.name) };
  });

  const missing: string[] = [];
  if (!input.application.ownerName) missing.push("Application owner");
  if (!input.application.repositoryUrl) missing.push("Repository URL");
  if (!input.application.productionUrl) missing.push("Production URL");
  for (const s of services) {
    if (!s.accountOwner) missing.push(`Account owner for ${s.name}`);
    if (!s.recoveryNotes) missing.push(`Recovery notes for ${s.name}`);
  }
  if (!docsMention("backup").length) missing.push("Documented backup strategy");
  if (!docsMention("deployment").length && !deployScripts.length) missing.push("Deployment procedure");

  return {
    generator: "NEXAVRYN NX Continuity 1.0",
    generatedAt: (input.generatedAt ?? new Date()).toISOString(),
    application: input.application,
    snapshot: input.snapshot,
    overview: b.summary,
    stack: b.technologies.map((t) => ({ name: t.name, category: t.category, classification: t.classification })),
    services,
    repository: { url: input.application.repositoryUrl, branch: input.application.primaryBranch, archiveSha256: b.archive.sha256, packageManager: b.packageManager, lockfiles: b.lockfiles },
    deployment: { configFiles: b.configFiles.filter((c) => ["vercel", "netlify", "fly", "render", "railway", "cloudflare", "docker", "docker_compose"].includes(c.kind)).map((c) => ({ path: c.path, notes: c.notes })), workflows: b.workflows.map((w) => ({ name: w.name, path: w.path, deploys: w.mentionsDeploy })), commands: deployScripts.map((s) => `${s.name}: ${s.command}`), documentedIn: docsMention("deployment") },
    environment: b.envVars.filter((e) => !e.platformProvided).map((e) => ({ name: e.name, secretLike: e.looksSecret, public: e.isPublic, documented: e.documentedIn.length > 0 })),
    database: { tables: b.database.tables.map((t) => ({ name: t.name, columns: t.columns.length, source: t.path })), migrationFiles: b.database.migrationFiles.length, migrationCommands: migrateScripts.map((s) => `${s.name}: ${s.command}`), backupDocumentedIn: docsMention("backup") },
    dependencies: { direct: b.dependencies.length, production: b.dependencies.filter((d) => d.kind === "production").length },
    scenarios,
    risks: input.risks.map((r) => ({ severity: r.severity, title: r.title, recommendation: r.recommendation })),
    missing,
    limitations: [
      "This package is generated from repository evidence and information entered in NEXAVRYN. It is not proof that the application can be recovered.",
      "Procedures marked 'documented' or 'user-confirmed' have not been verified by NEXAVRYN. Only procedures with a recorded test date are marked 'tested'.",
      "Environment variable values, credentials and customer data are intentionally excluded.",
    ],
  };
}

const STATUS_LABEL: Record<ProcedureStatus, string> = {
  tested: "Tested procedure",
  user_confirmed: "User-confirmed procedure",
  documented: "Documented procedure",
  missing: "Missing recovery information",
};

export function renderRecoveryMarkdown(input: RecoveryInput): string {
  const d = buildRecoveryData(input);
  const L: string[] = [];
  L.push(`# Recovery package — ${d.application.name}`, "");
  L.push(`Generated by NEXAVRYN on ${d.generatedAt} from snapshot "${d.snapshot.label}" (${d.snapshot.createdAt}).`, "");
  L.push("> " + d.limitations.join("\n> "), "");
  L.push("## 1. Application overview", "", d.application.description || MISSING, "", d.overview, "");
  L.push(`- Owner: ${d.application.ownerName ?? MISSING}`, `- Production URL: ${d.application.productionUrl ?? MISSING}`, `- Repository: ${d.repository.url ?? MISSING} (branch \`${d.repository.branch}\`)`, `- Snapshot fingerprint: \`${d.repository.archiveSha256.slice(0, 16)}\``, "");
  L.push("## 2. Technology stack", "");
  for (const t of d.stack) L.push(`- ${t.name} — ${t.category.replace(/_/g, " ")}${t.classification === "inferred" ? " (inferred)" : ""}`);
  L.push("", "## 3. Required external services and ownership", "");
  if (d.services.length === 0) L.push("No external services detected.");
  for (const s of d.services) {
    L.push(`### ${s.name} (${s.category.replace(/_/g, " ")})`, "");
    L.push(`- Status: **${STATUS_LABEL[s.procedureStatus]}**`);
    L.push(`- Evidence: \`${s.evidence ?? "n/a"}\`${s.classification === "inferred" ? " (inferred)" : ""}`);
    L.push(`- Account owner: ${s.accountOwner ?? MISSING}`);
    L.push(`- Responsible person: ${s.responsiblePerson ?? MISSING}`);
    L.push(`- Dashboard: ${s.dashboardUrl ?? MISSING}`);
    L.push(`- Billing responsibility: ${s.billingResponsibility ?? MISSING}`);
    if (s.renewalDate) L.push(`- Renewal date: ${s.renewalDate}`);
    L.push(`- Support contact: ${s.supportContact ?? MISSING}`);
    L.push(`- Recovery notes: ${s.recoveryNotes ? s.recoveryNotes.replace(/\n/g, " ") : MISSING}`);
    if (s.recoveryTestedAt) L.push(`- Last tested: ${s.recoveryTestedAt}`);
    L.push("");
  }
  L.push("## 4. Deployment", "");
  for (const c of d.deployment.configFiles) L.push(`- Config: \`${c.path}\`${c.notes.length ? ` — ${c.notes.join("; ")}` : ""}`);
  for (const w of d.deployment.workflows) L.push(`- Workflow: ${w.name} (\`${w.path}\`)${w.deploys ? " — appears to deploy" : ""}`);
  for (const c of d.deployment.commands) L.push(`- Command: \`${c}\``);
  if (d.deployment.documentedIn.length) L.push(`- Documented in: ${d.deployment.documentedIn.map((p) => `\`${p}\``).join(", ")}`);
  if (!d.deployment.configFiles.length && !d.deployment.commands.length) L.push(`- ${MISSING}: no deployment configuration found.`);
  L.push("", "## 5. Environment variables (names only)", "");
  for (const e of d.environment) L.push(`- \`${e.name}\`${e.secretLike ? " — secret; store in a password manager" : ""}${e.documented ? "" : " — not documented"}`);
  if (!d.environment.length) L.push("None detected.");
  L.push("", "## 6. Database", "");
  L.push(`- Tables detected: ${d.database.tables.length}`, `- Migration files: ${d.database.migrationFiles}`);
  for (const c of d.database.migrationCommands) L.push(`- Migration command: \`${c}\``);
  L.push(`- Backups documented in: ${d.database.backupDocumentedIn.length ? d.database.backupDocumentedIn.join(", ") : MISSING}`);
  for (const t of d.database.tables) L.push(`  - ${t.name} (${t.columns} columns) — \`${t.source}\``);
  L.push("", "## 7. Recovery scenarios", "");
  L.push("| Scenario | Status | Related services |", "|---|---|---|");
  for (const s of d.scenarios) L.push(`| ${s.title} | ${STATUS_LABEL[s.status]} | ${s.relatedServices.join(", ") || "—"} |`);
  L.push("", "## 8. Recovery checklist", "");
  L.push("- [ ] Confirm access to the source repository and a recent clone");
  L.push("- [ ] Confirm login access to every service listed in section 3");
  L.push("- [ ] Retrieve environment variable values from the secure store (not from this document)");
  L.push("- [ ] Restore or recreate the database and apply migrations");
  L.push("- [ ] Deploy the application and verify sign-in, core flows and billing");
  L.push("- [ ] Update DNS if the hosting provider changed");
  L.push("- [ ] Record the date and outcome of this recovery test in NEXAVRYN");
  L.push("", "## 9. Known risks", "");
  for (const r of d.risks) L.push(`- [${r.severity}] ${r.title} — ${r.recommendation}`);
  if (!d.risks.length) L.push("No open risks from NEXAVRYN's rules.");
  L.push("", "## 10. Missing information", "");
  for (const m of d.missing) L.push(`- [ ] ${m}`);
  if (!d.missing.length) L.push("Nothing flagged.");
  L.push("");
  return L.join("\n");
}

function h(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Printable HTML: the Markdown rendered with a tiny, safe converter (all text escaped). */
export function renderRecoveryHtml(input: RecoveryInput): string {
  const md = renderRecoveryMarkdown(input);
  const lines = md.split("\n");
  const out: string[] = [];
  let inList = false;
  let inTable = false;
  const inline = (s: string) => h(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  for (const line of lines) {
    if (/^\|/.test(line)) {
      if (/^\|---/.test(line)) continue;
      const cells = line.split("|").slice(1, -1).map((c) => c.trim());
      if (!inTable) {
        out.push("<table><thead><tr>" + cells.map((c) => `<th>${inline(c)}</th>`).join("") + "</tr></thead><tbody>");
        inTable = true;
      } else out.push("<tr>" + cells.map((c) => `<td>${inline(c)}</td>`).join("") + "</tr>");
      continue;
    } else if (inTable) {
      out.push("</tbody></table>");
      inTable = false;
    }
    const li = line.match(/^\s*- (\[ \] )?(.*)$/);
    if (li) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${li[1] ? "☐ " : ""}${inline(li[2])}</li>`);
      continue;
    } else if (inList) {
      out.push("</ul>");
      inList = false;
    }
    const hm = line.match(/^(#{1,3}) (.*)$/);
    if (hm) out.push(`<h${hm[1].length}>${inline(hm[2])}</h${hm[1].length}>`);
    else if (line.startsWith("> ")) out.push(`<blockquote>${inline(line.slice(2))}</blockquote>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (inList) out.push("</ul>");
  if (inTable) out.push("</tbody></table>");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Recovery package — ${h(input.application.name)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{font:14px/1.55 -apple-system,Segoe UI,Inter,sans-serif;color:#0f172a;max-width:860px;margin:32px auto;padding:0 24px}
h1{font-size:24px;border-bottom:2px solid #0f172a;padding-bottom:8px}h2{font-size:18px;margin-top:28px;border-bottom:1px solid #cbd5e1;padding-bottom:4px}h3{font-size:15px;margin-top:18px}
code{font:12px ui-monospace,SFMono-Regular,Menlo,monospace;background:#f1f5f9;padding:1px 4px;border-radius:3px}
blockquote{border-left:3px solid #f59e0b;margin:8px 0;padding:4px 12px;color:#475569;background:#fffbeb}
table{border-collapse:collapse;width:100%;margin:8px 0}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;font-size:13px}th{background:#f8fafc}
ul{padding-left:20px}@media print{body{margin:0}a{color:inherit}}
</style></head><body>${out.join("\n")}<p style="margin-top:32px;color:#64748b;font-size:12px">Generated by NEXAVRYN. Print to PDF from your browser if you need a PDF copy.</p></body></html>`;
}
