// NX Blueprint: turns an extracted archive into a structured, redacted Blueprint.

import type { ExtractedArchive } from "./archive";
import {
  DETECTOR_VERSIONS,
  FindingCollector,
  detectCi,
  detectConfig,
  detectDatabase,
  detectDocs,
  detectEnv,
  detectLanguages,
  detectPackages,
  detectRoutes,
  detectSourcePatterns,
  type DetectorContext,
} from "./detectors";
import { BLUEPRINT_SCHEMA_VERSION, type Blueprint, type FindingCategory, type TechnologyFinding } from "./types";

export const ENGINE_VERSION = "1.0.0";
const MAX_MANIFEST_ENTRIES = 5000;

export function runBlueprint(archive: ExtractedArchive, now: Date = new Date()): Blueprint {
  const paths = [...archive.files.keys()].sort();
  const ctx: DetectorContext = { files: archive.files, paths };
  const out = new FindingCollector();

  const pkg = detectPackages(ctx, out);
  const languages = detectLanguages(ctx, out);
  const configFiles = detectConfig(ctx, out);
  const workflows = detectCi(ctx, out);
  const envVars = detectEnv(ctx);
  const database = detectDatabase(ctx, out);
  const routes = detectRoutes(ctx);
  const docs = detectDocs(ctx);
  detectSourcePatterns(ctx, out);

  const technologies = out.list();
  const dirCounts = new Map<string, number>();
  for (const m of archive.manifest) {
    const top = m.path.includes("/") ? m.path.split("/")[0] : "(root)";
    dirCounts.set(top, (dirCounts.get(top) ?? 0) + 1);
  }
  const warnings = [...archive.warnings];
  if (archive.manifest.length > MAX_MANIFEST_ENTRIES) {
    warnings.push({ code: "manifest_truncated", message: `File manifest truncated to ${MAX_MANIFEST_ENTRIES} entries.` });
  }

  const blueprint: Blueprint = {
    schemaVersion: BLUEPRINT_SCHEMA_VERSION,
    engine: { name: "NX Blueprint", version: ENGINE_VERSION, detectors: { ...DETECTOR_VERSIONS } },
    generatedAt: now.toISOString(),
    archive: {
      sha256: archive.sha256,
      rootName: archive.rootName,
      fileCount: archive.fileCount,
      analyzedFileCount: archive.files.size,
      totalBytes: archive.totalBytes,
    },
    summary: "",
    packageManager: pkg.packageManager,
    lockfiles: pkg.lockfiles,
    languages,
    technologies,
    dependencies: pkg.dependencies,
    envVars,
    database,
    routes,
    workflows,
    docs,
    configFiles,
    scripts: pkg.scripts,
    topDirectories: [...dirCounts.entries()].map(([name, files]) => ({ name, files })).sort((a, b) => b.files - a.files).slice(0, 15),
    excludedSensitiveFiles: archive.excludedSensitive,
    warnings,
    files: archive.manifest.slice(0, MAX_MANIFEST_ENTRIES),
  };
  blueprint.summary = summarise(blueprint);
  return blueprint;
}

export function techByCategory(b: Pick<Blueprint, "technologies">, cat: FindingCategory): TechnologyFinding[] {
  return b.technologies.filter((t) => t.category === cat);
}

function list(names: string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Deterministic plain-language summary. No AI involved. */
export function summarise(b: Blueprint): string {
  const frameworks = techByCategory(b, "framework").filter((t) => !["react", "vite"].includes(t.technology) || techByCategory(b, "framework").length === 1);
  const lang = b.languages.find((l) => !["CSS", "SCSS", "HTML", "SQL", "Prisma", "Shell"].includes(l.name))?.name;
  const services = b.technologies.filter((t) => ["database", "auth", "payments", "email", "ai_provider", "storage", "background_jobs", "external_api", "monitoring", "analytics"].includes(t.category));
  const hosting = techByCategory(b, "hosting");
  const api = b.routes.filter((r) => r.kind === "api").length;
  const pages = b.routes.filter((r) => r.kind === "page").length;
  const parts: string[] = [];
  const fw = frameworks.map((f) => f.name);
  parts.push(
    `This repository appears to be ${fw.length ? `a ${list(fw)} application` : "a software project"}${lang ? ` written mainly in ${lang}` : ""}.`,
  );
  if (pages || api) parts.push(`It defines ${pages} page route${pages === 1 ? "" : "s"} and ${api} API route${api === 1 ? "" : "s"}.`);
  if (services.length) parts.push(`It integrates with ${list([...new Set(services.map((s) => s.name))].slice(0, 8))}.`);
  if (b.database.tables.length) parts.push(`${b.database.tables.length} database table${b.database.tables.length === 1 ? " was" : "s were"} found in schema or migration files.`);
  if (hosting.length) {
    const confirmed = hosting.filter((h) => h.classification === "confirmed");
    parts.push(
      confirmed.length
        ? `Hosting configuration is present for ${list(confirmed.map((h) => h.name))}.`
        : `Hosting is likely ${list(hosting.map((h) => h.name))} (inferred, not confirmed).`,
    );
  } else {
    parts.push("The hosting provider could not be determined from the repository.");
  }
  const required = b.envVars.filter((e) => !e.platformProvided).length;
  if (required) parts.push(`${required} environment variable name${required === 1 ? " is" : "s are"} referenced or documented.`);
  parts.push("Findings describe what the repository declares; they do not prove what is deployed or running.");
  return parts.join(" ");
}
