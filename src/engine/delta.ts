// NX Delta: structured comparison between two Blueprints.
// Severity comes only from the documented rule table below (also in
// docs/ENGINES.md). A detected change is not a vulnerability or an incident.

import { AUTH_CATEGORIES, BILLING_CATEGORIES } from "./catalog";
import type { Blueprint, Evidence, Severity } from "./types";

export interface ChangeRecord {
  key: string;
  ruleId: string;
  category:
    | "dependency" | "technology" | "external_service" | "environment" | "database"
    | "api_route" | "page_route" | "deployment" | "authentication" | "billing" | "documentation" | "security";
  severity: Severity;
  title: string;
  before: unknown;
  after: unknown;
  evidence: Evidence[];
  impact: string;
}

export interface DeltaRule {
  id: string;
  severity: Severity;
  description: string;
}

export const DELTA_RULES: Record<string, DeltaRule> = {
  "dep.added": { id: "dep.added", severity: "low", description: "A direct dependency was added." },
  "dep.removed": { id: "dep.removed", severity: "low", description: "A direct dependency was removed." },
  "dep.major": { id: "dep.major", severity: "moderate", description: "A dependency's declared major version changed." },
  "dep.minor": { id: "dep.minor", severity: "low", description: "A dependency's declared minor version changed." },
  "dep.patch": { id: "dep.patch", severity: "informational", description: "A dependency's declared patch version or range changed." },
  "service.added": { id: "service.added", severity: "moderate", description: "A new external service integration appeared. New accounts, credentials, costs and data flows may be involved." },
  "service.removed": { id: "service.removed", severity: "moderate", description: "An external service integration disappeared. Confirm it is no longer needed in production." },
  "tech.added": { id: "tech.added", severity: "informational", description: "A technology (library, framework, tool) was detected for the first time." },
  "tech.removed": { id: "tech.removed", severity: "low", description: "A previously detected technology is no longer detected." },
  "auth.changed": { id: "auth.changed", severity: "high", description: "An authentication-related technology was added or removed." },
  "billing.changed": { id: "billing.changed", severity: "high", description: "A payment or billing technology was added or removed." },
  "env.added": { id: "env.added", severity: "moderate", description: "A new environment variable name is required. Deployments will need it configured." },
  "env.removed": { id: "env.removed", severity: "low", description: "An environment variable name is no longer referenced or documented." },
  "db.table_added": { id: "db.table_added", severity: "low", description: "A database table definition was added." },
  "db.table_removed": { id: "db.table_removed", severity: "high", description: "A database table definition was removed. Production data could be affected if the removal is migrated." },
  "db.table_changed": { id: "db.table_changed", severity: "moderate", description: "A table's column definitions changed." },
  "route.api_added": { id: "route.api_added", severity: "low", description: "An API route was added (new externally reachable surface)." },
  "route.api_removed": { id: "route.api_removed", severity: "moderate", description: "An API route was removed. Existing clients or webhooks may depend on it." },
  "route.page_added": { id: "route.page_added", severity: "informational", description: "A page route was added." },
  "route.page_removed": { id: "route.page_removed", severity: "low", description: "A page route was removed." },
  "deploy.config_changed": { id: "deploy.config_changed", severity: "moderate", description: "Deployment or hosting configuration changed." },
  "deploy.config_added": { id: "deploy.config_added", severity: "moderate", description: "A deployment or hosting configuration file was added." },
  "deploy.config_removed": { id: "deploy.config_removed", severity: "moderate", description: "A deployment or hosting configuration file was removed." },
  "ci.changed": { id: "ci.changed", severity: "low", description: "A CI/CD workflow was added, removed or modified." },
  "docs.changed": { id: "docs.changed", severity: "informational", description: "Operational documentation changed." },
  "security.sensitive_file": { id: "security.sensitive_file", severity: "critical", description: "A potentially sensitive file (for example a real .env file or private key) appeared in the imported snapshot. It was excluded and not read, but its presence in the source tree should be reviewed." },
};

const SERVICE_LIKE = new Set(["database", "auth", "payments", "email", "ai_provider", "external_api", "storage", "background_jobs", "monitoring", "analytics", "hosting", "cache"]);
const DEPLOY_KINDS = new Set(["vercel", "netlify", "fly", "render", "railway", "cloudflare", "docker", "docker_compose", "nextjs"]);

function semverParts(range: string): [number, number, number] | null {
  const m = range.match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}

function rule(id: string) {
  return DELTA_RULES[id];
}

export function compareBlueprints(base: Blueprint, target: Blueprint): ChangeRecord[] {
  const changes: ChangeRecord[] = [];
  const push = (c: Omit<ChangeRecord, "severity" | "impact"> & { impact?: string }) => {
    const r = rule(c.ruleId);
    changes.push({ ...c, severity: r.severity, impact: c.impact ?? r.description });
  };

  // Dependencies (keyed by manifest + name)
  const depKey = (d: Blueprint["dependencies"][number]) => `${d.manifestPath}::${d.name}`;
  const baseDeps = new Map(base.dependencies.map((d) => [depKey(d), d]));
  const targetDeps = new Map(target.dependencies.map((d) => [depKey(d), d]));
  for (const [k, d] of targetDeps) {
    const old = baseDeps.get(k);
    if (!old) {
      push({ key: `dep:+:${k}`, ruleId: "dep.added", category: "dependency", title: `Dependency added: ${d.name}`, before: null, after: { range: d.declaredRange, kind: d.kind }, evidence: [{ path: d.manifestPath, excerpt: `"${d.name}": "${d.declaredRange}"` }] });
    } else if (old.declaredRange !== d.declaredRange) {
      const a = semverParts(old.declaredRange);
      const b = semverParts(d.declaredRange);
      const id = a && b ? (a[0] !== b[0] ? "dep.major" : a[1] !== b[1] ? "dep.minor" : "dep.patch") : "dep.patch";
      push({ key: `dep:~:${k}`, ruleId: id, category: "dependency", title: `Dependency updated: ${d.name} ${old.declaredRange} → ${d.declaredRange}`, before: { range: old.declaredRange }, after: { range: d.declaredRange }, evidence: [{ path: d.manifestPath, excerpt: `"${d.name}": "${d.declaredRange}"` }] });
    }
  }
  for (const [k, d] of baseDeps) {
    if (!targetDeps.has(k)) push({ key: `dep:-:${k}`, ruleId: "dep.removed", category: "dependency", title: `Dependency removed: ${d.name}`, before: { range: d.declaredRange, kind: d.kind }, after: null, evidence: [{ path: d.manifestPath }] });
  }

  // Technologies and services
  const baseTech = new Map(base.technologies.map((t) => [t.key, t]));
  const targetTech = new Map(target.technologies.map((t) => [t.key, t]));
  for (const [k, t] of targetTech) {
    if (baseTech.has(k)) continue;
    const id = AUTH_CATEGORIES.has(t.category) ? "auth.changed" : BILLING_CATEGORIES.has(t.category) ? "billing.changed" : SERVICE_LIKE.has(t.category) ? "service.added" : "tech.added";
    const category = id === "auth.changed" ? "authentication" : id === "billing.changed" ? "billing" : id === "service.added" ? "external_service" : "technology";
    push({ key: `tech:+:${k}`, ruleId: id, category, title: `${category === "technology" ? "Technology" : "Service"} detected: ${t.name}`, before: null, after: { name: t.name, category: t.category, classification: t.classification }, evidence: t.evidence.slice(0, 3) });
  }
  for (const [k, t] of baseTech) {
    if (targetTech.has(k)) continue;
    const id = AUTH_CATEGORIES.has(t.category) ? "auth.changed" : BILLING_CATEGORIES.has(t.category) ? "billing.changed" : SERVICE_LIKE.has(t.category) ? "service.removed" : "tech.removed";
    const category = id === "auth.changed" ? "authentication" : id === "billing.changed" ? "billing" : id === "service.removed" ? "external_service" : "technology";
    push({ key: `tech:-:${k}`, ruleId: id, category, title: `${category === "technology" ? "Technology" : "Service"} no longer detected: ${t.name}`, before: { name: t.name, category: t.category }, after: null, evidence: t.evidence.slice(0, 3) });
  }

  // Environment variables
  const baseEnv = new Map(base.envVars.map((e) => [e.name, e]));
  const targetEnv = new Map(target.envVars.map((e) => [e.name, e]));
  for (const [name, e] of targetEnv) {
    if (!baseEnv.has(name) && !e.platformProvided) {
      push({ key: `env:+:${name}`, ruleId: "env.added", category: "environment", title: `Environment variable added: ${name}`, before: null, after: { documented: e.documentedIn.length > 0, secretLike: e.looksSecret }, evidence: [...e.documentedIn, ...e.referencedIn].slice(0, 3).map((path) => ({ path })) });
    }
  }
  for (const [name, e] of baseEnv) {
    if (!targetEnv.has(name) && !e.platformProvided) {
      push({ key: `env:-:${name}`, ruleId: "env.removed", category: "environment", title: `Environment variable removed: ${name}`, before: { documented: e.documentedIn.length > 0 }, after: null, evidence: [...e.documentedIn, ...e.referencedIn].slice(0, 3).map((path) => ({ path })) });
    }
  }

  // Database
  const tKey = (t: Blueprint["database"]["tables"][number]) => (t.schema && t.schema !== "public" ? `${t.schema}.` : "") + t.name;
  const baseTables = new Map(base.database.tables.map((t) => [tKey(t), t]));
  const targetTables = new Map(target.database.tables.map((t) => [tKey(t), t]));
  for (const [k, t] of targetTables) {
    const old = baseTables.get(k);
    if (!old) {
      push({ key: `db:+:${k}`, ruleId: "db.table_added", category: "database", title: `Table added: ${k}`, before: null, after: { columns: t.columns.map((c) => c.name) }, evidence: [{ path: t.path }] });
    } else if (old.fingerprint !== t.fingerprint) {
      const added = t.columns.filter((c) => !old.columns.some((o) => o.name === c.name)).map((c) => c.name);
      const removed = old.columns.filter((c) => !t.columns.some((n) => n.name === c.name)).map((c) => c.name);
      push({ key: `db:~:${k}`, ruleId: "db.table_changed", category: "database", title: `Table changed: ${k}${added.length ? ` (+${added.join(", ")})` : ""}${removed.length ? ` (−${removed.join(", ")})` : ""}`, before: { columns: old.columns }, after: { columns: t.columns }, evidence: [{ path: t.path }] });
    }
  }
  for (const [k, t] of baseTables) {
    if (!targetTables.has(k)) push({ key: `db:-:${k}`, ruleId: "db.table_removed", category: "database", title: `Table definition removed: ${k}`, before: { columns: t.columns.map((c) => c.name) }, after: null, evidence: [{ path: t.path }] });
  }

  // Routes
  const rKey = (r: Blueprint["routes"][number]) => `${r.kind}:${r.path}:${r.kind === "server_action" ? r.file : ""}`;
  const baseRoutes = new Map(base.routes.filter((r) => r.kind !== "server_action").map((r) => [rKey(r), r]));
  const targetRoutes = new Map(target.routes.filter((r) => r.kind !== "server_action").map((r) => [rKey(r), r]));
  for (const [k, r] of targetRoutes) {
    if (!baseRoutes.has(k)) push({ key: `route:+:${k}`, ruleId: r.kind === "api" ? "route.api_added" : "route.page_added", category: r.kind === "api" ? "api_route" : "page_route", title: `${r.kind === "api" ? "API" : "Page"} route added: ${r.path}`, before: null, after: { methods: r.methods }, evidence: [{ path: r.file }] });
  }
  for (const [k, r] of baseRoutes) {
    if (!targetRoutes.has(k)) push({ key: `route:-:${k}`, ruleId: r.kind === "api" ? "route.api_removed" : "route.page_removed", category: r.kind === "api" ? "api_route" : "page_route", title: `${r.kind === "api" ? "API" : "Page"} route removed: ${r.path}`, before: { methods: r.methods }, after: null, evidence: [{ path: r.file }] });
  }

  // Deployment configuration
  const baseCfg = new Map(base.configFiles.filter((c) => DEPLOY_KINDS.has(c.kind)).map((c) => [c.path, c]));
  const targetCfg = new Map(target.configFiles.filter((c) => DEPLOY_KINDS.has(c.kind)).map((c) => [c.path, c]));
  for (const [p, c] of targetCfg) {
    const old = baseCfg.get(p);
    if (!old) push({ key: `cfg:+:${p}`, ruleId: "deploy.config_added", category: "deployment", title: `Deployment configuration added: ${p}`, before: null, after: { notes: c.notes }, evidence: [{ path: p }] });
    else if (old.fingerprint !== c.fingerprint) push({ key: `cfg:~:${p}`, ruleId: "deploy.config_changed", category: "deployment", title: `Deployment configuration changed: ${p}`, before: { notes: old.notes }, after: { notes: c.notes }, evidence: [{ path: p }] });
  }
  for (const [p, c] of baseCfg) {
    if (!targetCfg.has(p)) push({ key: `cfg:-:${p}`, ruleId: "deploy.config_removed", category: "deployment", title: `Deployment configuration removed: ${p}`, before: { notes: c.notes }, after: null, evidence: [{ path: p }] });
  }

  // CI workflows (compare by path + triggers/actions/deploy flag)
  const wSig = (w: Blueprint["workflows"][number]) => JSON.stringify([w.name, w.triggers, w.actions, w.mentionsDeploy]);
  const baseWf = new Map(base.workflows.map((w) => [w.path, w]));
  const targetWf = new Map(target.workflows.map((w) => [w.path, w]));
  for (const [p, w] of targetWf) {
    const old = baseWf.get(p);
    if (!old || wSig(old) !== wSig(w)) push({ key: `ci:~:${p}`, ruleId: "ci.changed", category: "deployment", title: `${old ? "Workflow changed" : "Workflow added"}: ${w.name}`, before: old ? { triggers: old.triggers, actions: old.actions } : null, after: { triggers: w.triggers, actions: w.actions }, evidence: [{ path: p }] });
  }
  for (const [p, w] of baseWf) {
    if (!targetWf.has(p)) push({ key: `ci:-:${p}`, ruleId: "ci.changed", category: "deployment", title: `Workflow removed: ${w.name}`, before: { triggers: w.triggers }, after: null, evidence: [{ path: p }] });
  }

  // Documentation
  const baseDocs = new Map(base.docs.map((d) => [d.path, d]));
  for (const d of target.docs) {
    const old = baseDocs.get(d.path);
    if (!old) push({ key: `doc:+:${d.path}`, ruleId: "docs.changed", category: "documentation", title: `Documentation added: ${d.path}`, before: null, after: { headings: d.headings.slice(0, 8) }, evidence: [{ path: d.path }] });
    else if (old.fingerprint !== d.fingerprint) push({ key: `doc:~:${d.path}`, ruleId: "docs.changed", category: "documentation", title: `Documentation updated: ${d.path}`, before: { headings: old.headings.slice(0, 8) }, after: { headings: d.headings.slice(0, 8) }, evidence: [{ path: d.path }] });
  }
  for (const d of base.docs) {
    if (!target.docs.some((x) => x.path === d.path)) push({ key: `doc:-:${d.path}`, ruleId: "docs.changed", category: "documentation", title: `Documentation removed: ${d.path}`, before: { headings: d.headings.slice(0, 8) }, after: null, evidence: [{ path: d.path }] });
  }

  // Sensitive files newly present
  const baseSensitive = new Set(base.excludedSensitiveFiles);
  for (const p of target.excludedSensitiveFiles) {
    if (!baseSensitive.has(p)) push({ key: `sec:+:${p}`, ruleId: "security.sensitive_file", category: "security", title: `Potentially sensitive file present: ${p}`, before: null, after: { path: p }, evidence: [{ path: p, excerpt: "File excluded; contents were not read." }] });
  }

  const order = ["critical", "high", "moderate", "low", "informational"];
  return changes.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity) || a.title.localeCompare(b.title));
}

export function summariseChanges(changes: ChangeRecord[]) {
  const bySeverity: Record<Severity, number> = { informational: 0, low: 0, moderate: 0, high: 0, critical: 0 };
  const byCategory: Record<string, number> = {};
  for (const c of changes) {
    bySeverity[c.severity]++;
    byCategory[c.category] = (byCategory[c.category] ?? 0) + 1;
  }
  return { total: changes.length, bySeverity, byCategory };
}
