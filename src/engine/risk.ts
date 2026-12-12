// NX Risk: evidence-based operational risk rules.
// These rules check documentation, ownership and configuration hygiene. They
// are NOT a penetration test, vulnerability scan or security certification.

import { compareBlueprints, type ChangeRecord } from "./delta";
import type { Blueprint, Evidence, Severity } from "./types";

export type RiskClassification = "confirmed_finding" | "potential_risk" | "missing_information" | "user_reported" | "verified_vulnerability";

export interface RiskRecord {
  key: string;
  ruleId: string;
  title: string;
  description: string;
  severity: Severity;
  classification: RiskClassification;
  evidence: Evidence[];
  recommendation: string;
}

export interface RiskInput {
  blueprint: Blueprint;
  previous?: Blueprint | null;
  application: { ownerName: string | null; productionUrl: string | null };
  ownership: { serviceKey: string; recoveryNotes: string | null; accountOwner: string | null }[];
  /** Changes from the most recent comparison, with their review status. */
  changes?: (Pick<ChangeRecord, "key" | "severity" | "title" | "category"> & { reviewStatus: string })[];
}

export const RISK_RULES = {
  "env.undocumented": "Environment variables referenced in code but not documented in an example file.",
  "docs.no_deployment": "No deployment documentation found.",
  "docs.no_recovery": "No documented recovery procedure.",
  "docs.no_backup": "No documented backup strategy.",
  "deps.no_lockfile": "No package lockfile, so installs are not reproducible.",
  "owner.missing": "No application owner recorded.",
  "services.no_owner": "External services without a recorded account owner.",
  "changes.unreviewed": "Infrastructure changes of moderate severity or higher have not been reviewed.",
  "db.tables_removed": "Database table definitions were removed in the latest snapshot.",
  "auth.removed": "Authentication-related dependencies were removed in the latest snapshot.",
  "docs.outdated": "Infrastructure changed but operational documentation did not.",
  "import.sensitive_files": "Potentially sensitive files were included in the imported archive.",
  "env.public_secret": "A browser-exposed environment variable name looks like a secret.",
  "docs.no_readme": "No README found.",
} as const;

export function evaluateRisks(input: RiskInput): RiskRecord[] {
  const { blueprint: b, previous } = input;
  const risks: RiskRecord[] = [];
  const add = (r: RiskRecord) => risks.push(r);

  const undocumented = b.envVars.filter((e) => !e.platformProvided && e.referencedIn.length > 0 && e.documentedIn.length === 0);
  if (undocumented.length) {
    add({
      key: "env.undocumented", ruleId: "env.undocumented",
      title: `${undocumented.length} environment variable${undocumented.length === 1 ? " is" : "s are"} not documented`,
      description: `These names are read by the code but are missing from any .env.example-style file: ${undocumented.slice(0, 12).map((e) => e.name).join(", ")}${undocumented.length > 12 ? "…" : ""}. A new developer or a recovery deployment would not know to set them.`,
      severity: undocumented.some((e) => e.looksSecret) ? "moderate" : "low",
      classification: "confirmed_finding",
      evidence: undocumented.slice(0, 5).map((e) => ({ path: e.referencedIn[0], excerpt: e.name })),
      recommendation: "Add each name (without its value) to .env.example with a one-line description.",
    });
  }

  const publicSecrets = b.envVars.filter((e) => e.isPublic && /(SECRET|PRIVATE|SERVICE_ROLE|PASSWORD)/.test(e.name));
  if (publicSecrets.length) {
    add({
      key: "env.public_secret", ruleId: "env.public_secret",
      title: "A browser-exposed variable name looks like a secret",
      description: `Variables with a public prefix are bundled into browser code. Review: ${publicSecrets.map((e) => e.name).join(", ")}. This is based on the name only; the value was not inspected.`,
      severity: "high",
      classification: "potential_risk",
      evidence: publicSecrets.slice(0, 5).map((e) => ({ path: e.documentedIn[0] ?? e.referencedIn[0] ?? "", excerpt: e.name })),
      recommendation: "Confirm the value is safe to publish. If it is a secret, rotate it and move it to a server-only variable.",
    });
  }

  const docText = b.docs;
  if (!docText.some((d) => d.kind === "readme")) {
    add({ key: "docs.no_readme", ruleId: "docs.no_readme", title: "No README found", description: "The repository has no README at its root.", severity: "low", classification: "missing_information", evidence: [], recommendation: "Add a README describing what the application does and how to run it." });
  }
  if (!docText.some((d) => d.kind === "deployment" || d.mentions.deployment)) {
    add({ key: "docs.no_deployment", ruleId: "docs.no_deployment", title: "No deployment documentation", description: "No document in the repository explains how the application is deployed.", severity: "moderate", classification: "missing_information", evidence: [], recommendation: "Document the hosting provider, build command, environment variables and release steps (NEXAVRYN's recovery package can be a starting point)." });
  }
  const recoveryNotes = input.ownership.filter((o) => (o.recoveryNotes ?? "").trim().length > 0);
  if (!docText.some((d) => d.mentions.recovery) && recoveryNotes.length === 0) {
    add({ key: "docs.no_recovery", ruleId: "docs.no_recovery", title: "No documented recovery procedure", description: "Neither the repository nor NEXAVRYN's ownership records describe how to restore the application after a failure.", severity: "moderate", classification: "missing_information", evidence: [], recommendation: "Record recovery notes for each critical service in the Recovery Center, then test them." });
  }
  if (!docText.some((d) => d.mentions.backup) && b.database.tables.length > 0) {
    add({ key: "docs.no_backup", ruleId: "docs.no_backup", title: "No documented backup strategy", description: `${b.database.tables.length} database table(s) were detected but no document mentions backups.`, severity: "moderate", classification: "missing_information", evidence: b.database.tables.slice(0, 3).map((t) => ({ path: t.path, excerpt: t.name })), recommendation: "Document how the database is backed up, how often, and who can restore it." });
  }
  if (b.dependencies.length > 0 && b.lockfiles.length === 0) {
    add({ key: "deps.no_lockfile", ruleId: "deps.no_lockfile", title: "No package lockfile", description: "Dependencies are declared but no lockfile was found, so installs can resolve to different versions over time.", severity: "moderate", classification: "confirmed_finding", evidence: [{ path: b.dependencies[0].manifestPath }], recommendation: "Commit the lockfile generated by your package manager." });
  }
  if (!input.application.ownerName) {
    add({ key: "owner.missing", ruleId: "owner.missing", title: "No application owner recorded", description: "Nobody is recorded as responsible for this application.", severity: "low", classification: "missing_information", evidence: [], recommendation: "Set the application owner in the application settings." });
  }
  const services = b.technologies.filter((t) => ["database", "auth", "payments", "email", "ai_provider", "storage", "hosting"].includes(t.category) && t.classification === "confirmed");
  const ownedKeys = new Set(input.ownership.filter((o) => (o.accountOwner ?? "").trim()).map((o) => o.serviceKey));
  const unowned = services.filter((s) => !ownedKeys.has(s.technology));
  if (unowned.length) {
    add({ key: "services.no_owner", ruleId: "services.no_owner", title: `${unowned.length} service${unowned.length === 1 ? " has" : "s have"} no recorded account owner`, description: `No account owner is recorded for: ${unowned.map((s) => s.name).join(", ")}. If the person holding these accounts leaves, access could be lost.`, severity: "moderate", classification: "missing_information", evidence: unowned.slice(0, 5).map((s) => s.evidence[0]), recommendation: "Record the account owner and dashboard URL for each service in the Blueprint ownership panel." });
  }
  if (b.excludedSensitiveFiles.length) {
    add({ key: "import.sensitive_files", ruleId: "import.sensitive_files", title: "Potentially sensitive files were in the import", description: `${b.excludedSensitiveFiles.length} file(s) such as real environment files or keys were present in the uploaded archive. NEXAVRYN excluded them without reading them. If they are committed to your repository, the credentials may be exposed.`, severity: "high", classification: "confirmed_finding", evidence: b.excludedSensitiveFiles.slice(0, 5).map((path) => ({ path, excerpt: "excluded, not read" })), recommendation: "Remove these files from the repository and history, add them to .gitignore, and rotate any credentials they contained." });
  }

  if (previous) {
    const changes = compareBlueprints(previous, b);
    const removedTables = changes.filter((c) => c.ruleId === "db.table_removed");
    if (removedTables.length) {
      add({ key: "db.tables_removed", ruleId: "db.tables_removed", title: `${removedTables.length} database table definition${removedTables.length === 1 ? " was" : "s were"} removed`, description: `Removed: ${removedTables.map((c) => c.title.replace("Table definition removed: ", "")).join(", ")}. If this removal is migrated in production, data may be lost.`, severity: "high", classification: "potential_risk", evidence: removedTables.flatMap((c) => c.evidence).slice(0, 5), recommendation: "Confirm the removal is intentional and that a backup exists before applying the migration." });
    }
    const authRemoved = changes.filter((c) => c.ruleId === "auth.changed" && c.after === null);
    if (authRemoved.length) {
      add({ key: "auth.removed", ruleId: "auth.removed", title: "Authentication dependency removed", description: `No longer detected: ${authRemoved.map((c) => c.title.split(": ")[1]).join(", ")}. Confirm sign-in still works and that a replacement is in place.`, severity: "high", classification: "potential_risk", evidence: authRemoved.flatMap((c) => c.evidence).slice(0, 3), recommendation: "Test sign-up, sign-in and session handling before deploying." });
    }
    const infraChanged = changes.some((c) => ["external_service", "environment", "database", "deployment", "authentication", "billing"].includes(c.category));
    const docsChanged = changes.some((c) => c.category === "documentation");
    if (infraChanged && !docsChanged) {
      add({ key: "docs.outdated", ruleId: "docs.outdated", title: "Documentation may be outdated", description: "Infrastructure-related changes were detected since the previous snapshot, but no documentation file changed.", severity: "low", classification: "potential_risk", evidence: changes.filter((c) => c.category !== "dependency").slice(0, 3).flatMap((c) => c.evidence).slice(0, 3), recommendation: "Review README / deployment docs and regenerate the AI context and recovery packages." });
    }
  }

  const unreviewed = (input.changes ?? []).filter((c) => c.reviewStatus === "new" && ["moderate", "high", "critical"].includes(c.severity));
  if (unreviewed.length) {
    add({ key: "changes.unreviewed", ruleId: "changes.unreviewed", title: `${unreviewed.length} significant change${unreviewed.length === 1 ? "" : "s"} not yet reviewed`, description: `Unreviewed: ${unreviewed.slice(0, 6).map((c) => c.title).join("; ")}${unreviewed.length > 6 ? "…" : ""}.`, severity: unreviewed.some((c) => c.severity === "critical" || c.severity === "high") ? "moderate" : "low", classification: "confirmed_finding", evidence: [], recommendation: "Open Change Intelligence and mark each change acknowledged or reviewed." });
  }
  return risks;
}
