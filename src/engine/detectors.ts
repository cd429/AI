// NX Blueprint detectors. Each detector is deterministic: the same files always
// produce the same output. Detectors never execute repository code.

import { createHash } from "node:crypto";
import { TECHNOLOGIES, TECH_BY_KEY, technologiesForPackage, type TechnologyDef } from "./catalog";
import { excerpt, redact } from "./redact";
import type {
  ConfigFileRecord,
  DbColumn,
  DbTable,
  DependencyRecord,
  DocRecord,
  EnvVarRecord,
  Evidence,
  TechnologyFinding,
  RouteRecord,
  WorkflowRecord,
  DetectionMethod,
  Confidence,
  EvidenceClass,
} from "./types";

export const DETECTOR_VERSIONS = {
  packages: "1.0.0",
  config: "1.0.0",
  languages: "1.0.0",
  ci: "1.0.0",
  env: "1.0.0",
  database: "1.0.0",
  routes: "1.0.0",
  docs: "1.0.0",
  source_patterns: "1.0.0",
} as const;

export type DetectorId = keyof typeof DETECTOR_VERSIONS;

export interface DetectorContext {
  files: Map<string, string>;
  paths: string[];
}

export const fingerprint = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

const basename = (p: string) => p.split("/").pop() ?? p;

export class FindingCollector {
  private map = new Map<string, TechnologyFinding>();

  add(
    def: TechnologyDef | { key: string; name: string; category: TechnologyDef["category"]; vendor?: string; description?: string; docsUrl?: string },
    opts: { detector: DetectorId; method: DetectionMethod; confidence: Confidence; classification: EvidenceClass; evidence: Evidence },
  ) {
    const key = `tech:${def.key}`;
    const existing = this.map.get(key);
    const rank = (c: Confidence) => (c === "high" ? 3 : c === "medium" ? 2 : 1);
    if (existing) {
      if (existing.evidence.length < 8 && !existing.evidence.some((e) => e.path === opts.evidence.path && e.excerpt === opts.evidence.excerpt)) {
        existing.evidence.push(opts.evidence);
      }
      if (rank(opts.confidence) > rank(existing.confidence)) {
        existing.confidence = opts.confidence;
        existing.method = opts.method;
        existing.detector = opts.detector;
        existing.detectorVersion = DETECTOR_VERSIONS[opts.detector];
      }
      if (opts.classification === "confirmed") existing.classification = "confirmed";
      return;
    }
    this.map.set(key, {
      key,
      technology: def.key,
      name: def.name,
      category: def.category,
      vendor: def.vendor,
      description: def.description,
      docsUrl: def.docsUrl,
      method: opts.method,
      confidence: opts.confidence,
      classification: opts.classification,
      evidence: [opts.evidence],
      detector: opts.detector,
      detectorVersion: DETECTOR_VERSIONS[opts.detector],
    });
  }

  has(key: string) {
    return this.map.has(`tech:${key}`);
  }

  list(): TechnologyFinding[] {
    return [...this.map.values()].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function lineOf(text: string, needle: string): number | undefined {
  const idx = text.indexOf(needle);
  if (idx < 0) return undefined;
  return text.slice(0, idx).split("\n").length;
}

// ------------------------------------------------------------------ packages
export function detectPackages(ctx: DetectorContext, out: FindingCollector) {
  const dependencies: DependencyRecord[] = [];
  const scripts: { name: string; command: string; manifestPath: string }[] = [];
  const lockfiles = ctx.paths.filter((p) => ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb", "bun.lock", "npm-shrinkwrap.json"].includes(basename(p)));
  let packageManager: string | null = null;

  const manifests = ctx.paths.filter((p) => basename(p) === "package.json").sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
  for (const manifestPath of manifests) {
    const pkg = safeJson(ctx.files.get(manifestPath) ?? "") as Record<string, unknown> | null;
    if (!pkg || typeof pkg !== "object") continue;
    const dir = manifestPath.includes("/") ? manifestPath.slice(0, manifestPath.lastIndexOf("/") + 1) : "";
    const lockText = ctx.files.get(`${dir}package-lock.json`);
    const lock = lockText ? (safeJson(lockText) as { packages?: Record<string, { version?: string; license?: string }> } | null) : null;

    if (!packageManager && typeof pkg.packageManager === "string") packageManager = pkg.packageManager.split("@")[0];

    const groups: [string, DependencyRecord["kind"]][] = [
      ["dependencies", "production"],
      ["devDependencies", "development"],
      ["peerDependencies", "peer"],
      ["optionalDependencies", "optional"],
    ];
    for (const [field, kind] of groups) {
      const deps = pkg[field];
      if (!deps || typeof deps !== "object") continue;
      for (const [name, range] of Object.entries(deps as Record<string, unknown>)) {
        if (typeof range !== "string" || name.length > 214) continue;
        const locked = lock?.packages?.[`${dir ? dir.replace(/\/$/, "/") : ""}node_modules/${name}`] ?? lock?.packages?.[`node_modules/${name}`];
        dependencies.push({
          name,
          declaredRange: range.slice(0, 100),
          installedVersion: locked?.version,
          kind,
          direct: true,
          license: locked?.license,
          registry: "npm",
          manifestPath,
        });
        for (const def of technologiesForPackage(name)) {
          out.add(def, {
            detector: "packages",
            method: "manifest_dependency",
            confidence: kind === "production" || kind === "development" ? "high" : "medium",
            classification: "confirmed",
            evidence: { path: manifestPath, excerpt: excerpt(`"${name}": "${range}"`), line: lineOf(ctx.files.get(manifestPath)!, `"${name}"`) },
          });
        }
      }
    }
    if (pkg.scripts && typeof pkg.scripts === "object") {
      for (const [name, command] of Object.entries(pkg.scripts as Record<string, unknown>)) {
        if (typeof command === "string") scripts.push({ name, command: redact(command).slice(0, 300), manifestPath });
      }
    }
    const engines = pkg.engines as Record<string, unknown> | undefined;
    if (engines && typeof engines.node === "string") {
      out.add({ key: "nodejs", name: "Node.js", category: "runtime", description: `Node.js runtime (engines: ${engines.node.slice(0, 40)}).`, docsUrl: "https://nodejs.org" }, {
        detector: "packages", method: "config_file", confidence: "high", classification: "confirmed",
        evidence: { path: manifestPath, excerpt: excerpt(`"node": "${engines.node}"`) },
      });
    } else if (manifestPath === manifests[0]) {
      out.add({ key: "nodejs", name: "Node.js", category: "runtime", description: "Node.js runtime (inferred from package.json).", docsUrl: "https://nodejs.org" }, {
        detector: "packages", method: "file_presence", confidence: "medium", classification: "inferred",
        evidence: { path: manifestPath },
      });
    }
  }

  if (!packageManager) {
    const l = lockfiles.map(basename);
    packageManager = l.includes("pnpm-lock.yaml") ? "pnpm" : l.includes("yarn.lock") ? "yarn" : l.some((x) => x.startsWith("bun.lock")) ? "bun" : l.includes("package-lock.json") ? "npm" : manifests.length ? null : null;
  }
  for (const nvm of ctx.paths.filter((p) => [".nvmrc", ".node-version"].includes(basename(p)))) {
    out.add({ key: "nodejs", name: "Node.js", category: "runtime", description: "Node.js runtime.", docsUrl: "https://nodejs.org" }, {
      detector: "packages", method: "config_file", confidence: "high", classification: "confirmed",
      evidence: { path: nvm, excerpt: excerpt(ctx.files.get(nvm) ?? "") },
    });
  }
  return { dependencies, scripts, lockfiles, packageManager };
}

// ------------------------------------------------------------------ languages
const LANGUAGE_BY_EXT: Record<string, string> = {
  ts: "TypeScript", tsx: "TypeScript", mts: "TypeScript", cts: "TypeScript",
  js: "JavaScript", jsx: "JavaScript", mjs: "JavaScript", cjs: "JavaScript",
  py: "Python", go: "Go", rs: "Rust", rb: "Ruby", php: "PHP", java: "Java", kt: "Kotlin",
  swift: "Swift", cs: "C#", sql: "SQL", css: "CSS", scss: "SCSS", html: "HTML",
  vue: "Vue", svelte: "Svelte", astro: "Astro", prisma: "Prisma", sh: "Shell", dart: "Dart",
};

export function detectLanguages(ctx: DetectorContext, out: FindingCollector) {
  const counts = new Map<string, number>();
  for (const p of ctx.paths) {
    const ext = basename(p).includes(".") ? basename(p).split(".").pop()!.toLowerCase() : "";
    const lang = LANGUAGE_BY_EXT[ext];
    if (lang) counts.set(lang, (counts.get(lang) ?? 0) + 1);
  }
  const languages = [...counts.entries()].map(([name, files]) => ({ name, files })).sort((a, b) => b.files - a.files);
  for (const l of languages.filter((l) => ["TypeScript", "JavaScript", "Python", "Go", "Rust", "Ruby", "PHP", "Java", "Kotlin", "Swift", "C#", "Dart"].includes(l.name)).slice(0, 4)) {
    out.add({ key: `lang_${l.name.toLowerCase().replace(/[^a-z]/g, "")}`, name: l.name, category: "language", description: `${l.files} ${l.name} file(s).` }, {
      detector: "languages", method: "file_extension", confidence: "high", classification: "confirmed",
      evidence: { path: ctx.paths.find((p) => LANGUAGE_BY_EXT[p.split(".").pop()!.toLowerCase()] === l.name) ?? "" },
    });
  }
  return languages;
}

// ------------------------------------------------------------------ config files
export function detectConfig(ctx: DetectorContext, out: FindingCollector) {
  const configFiles: ConfigFileRecord[] = [];
  const record = (path: string, kind: string, notes: string[] = []) => {
    configFiles.push({ path, kind, fingerprint: fingerprint(redact(ctx.files.get(path) ?? "")), notes });
  };

  for (const def of TECHNOLOGIES) {
    for (const f of def.files ?? []) {
      const match = ctx.paths.find((p) => p === f || p.endsWith(`/${f}`));
      if (match) {
        out.add(def, { detector: "config", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path: match } });
      }
    }
  }

  for (const path of ctx.paths) {
    const name = basename(path);
    const text = ctx.files.get(path) ?? "";
    if (name === "vercel.json") {
      const json = safeJson(text) as Record<string, unknown> | null;
      const notes: string[] = [];
      if (json?.crons && Array.isArray(json.crons)) {
        notes.push(`${json.crons.length} cron job(s) declared`);
        out.add(TECH_BY_KEY.get("vercel_cron")!, { detector: "config", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path, excerpt: excerpt(JSON.stringify(json.crons)) } });
      }
      if (json?.regions) notes.push(`regions: ${JSON.stringify(json.regions).slice(0, 60)}`);
      if (json?.functions) notes.push("function configuration present");
      if (json?.headers) notes.push("custom headers configured");
      if (json?.redirects || json?.rewrites) notes.push("redirects/rewrites configured");
      record(path, "vercel", notes);
      out.add({ key: "vercel", name: "Vercel", category: "hosting", vendor: "Vercel", description: "Hosting configuration for Vercel is present in the repository.", docsUrl: "https://vercel.com/docs" }, {
        detector: "config", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path },
      });
    } else if (name === "netlify.toml") {
      record(path, "netlify");
      out.add({ key: "netlify", name: "Netlify", category: "hosting", vendor: "Netlify", description: "Netlify build configuration." }, { detector: "config", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path } });
    } else if (name === "fly.toml") {
      record(path, "fly");
      out.add({ key: "fly", name: "Fly.io", category: "hosting", description: "Fly.io application configuration." }, { detector: "config", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path } });
    } else if (name === "render.yaml") {
      record(path, "render");
      out.add({ key: "render", name: "Render", category: "hosting", description: "Render blueprint configuration." }, { detector: "config", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path } });
    } else if (name === "railway.json" || name === "railway.toml") {
      record(path, "railway");
      out.add({ key: "railway", name: "Railway", category: "hosting", description: "Railway configuration." }, { detector: "config", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path } });
    } else if (name === "wrangler.toml" || name === "wrangler.json" || name === "wrangler.jsonc") {
      record(path, "cloudflare");
      out.add({ key: "cloudflare_workers", name: "Cloudflare Workers", category: "hosting", vendor: "Cloudflare", description: "Cloudflare Workers configuration." }, { detector: "config", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path } });
    } else if (name === "Dockerfile" || name.endsWith(".Dockerfile")) {
      const from = [...text.matchAll(/^\s*FROM\s+([^\s]+)/gim)].map((m) => m[1]);
      record(path, "docker", from.length ? [`base image(s): ${from.join(", ").slice(0, 120)}`] : []);
      out.add({ key: "docker", name: "Docker", category: "hosting", description: "Container image definition." }, {
        detector: "config", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path, excerpt: from[0] ? excerpt(`FROM ${from[0]}`) : undefined },
      });
    } else if (/^(docker-)?compose(\.[\w-]+)?\.ya?ml$/.test(name)) {
      const images = [...text.matchAll(/^\s*image:\s*["']?([^\s"']+)/gim)].map((m) => m[1]);
      record(path, "docker_compose", images.length ? [`images: ${images.join(", ").slice(0, 160)}`] : []);
      for (const img of images) {
        if (/^postgres|\/postgres/i.test(img)) out.add({ key: "postgres_service", name: "PostgreSQL (container)", category: "database", description: "PostgreSQL service in Docker Compose." }, { detector: "config", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path, excerpt: excerpt(`image: ${img}`) } });
        if (/^redis|\/redis/i.test(img)) out.add({ key: "redis_service", name: "Redis (container)", category: "cache", description: "Redis service in Docker Compose." }, { detector: "config", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path, excerpt: excerpt(`image: ${img}`) } });
      }
    } else if (/^next\.config\.(js|mjs|ts|cjs)$/.test(name)) {
      const notes: string[] = [];
      if (/output\s*:\s*["']standalone["']/.test(text)) notes.push("standalone output");
      if (/output\s*:\s*["']export["']/.test(text)) notes.push("static export");
      if (/images\s*:/.test(text)) notes.push("image configuration");
      if (/headers\s*\(/.test(text)) notes.push("custom headers");
      if (/experimental\s*:/.test(text)) notes.push("experimental flags");
      record(path, "nextjs", notes);
    } else if (name === "tsconfig.json") {
      record(path, "typescript", /"strict"\s*:\s*true/.test(text) ? ["strict mode enabled"] : ["strict mode not enabled"]);
    } else if (path.endsWith("supabase/config.toml")) {
      record(path, "supabase");
    } else if (name === "middleware.ts" || name === "middleware.js" || name === "proxy.ts" || name === "proxy.js") {
      record(path, "edge_middleware");
    } else if (name === "components.json") {
      record(path, "shadcn");
    }
  }

  // Hosting inference when no explicit configuration exists.
  const hasHosting = ["vercel", "netlify", "fly", "render", "railway", "cloudflare_workers", "docker"].some((k) => out.has(k));
  if (!hasHosting && out.has("nextjs") && (out.has("vercel_analytics") || out.has("vercel_blob") || ctx.paths.some((p) => /@vercel\//.test(ctx.files.get(p) ?? "") && basename(p) === "package.json"))) {
    out.add({ key: "vercel", name: "Vercel", category: "hosting", vendor: "Vercel", description: "Likely hosted on Vercel (Vercel packages are used, but no hosting configuration file was found).", docsUrl: "https://vercel.com/docs" }, {
      detector: "config", method: "source_pattern", confidence: "low", classification: "inferred", evidence: { path: ctx.paths.find((p) => basename(p) === "package.json") ?? "package.json", excerpt: "@vercel/* package dependency" },
    });
  }
  return configFiles;
}

// ------------------------------------------------------------------ CI/CD
export function detectCi(ctx: DetectorContext, out: FindingCollector) {
  const workflows: WorkflowRecord[] = [];
  for (const path of ctx.paths) {
    const text = ctx.files.get(path);
    if (text === undefined) continue;
    if (/^\.github\/workflows\/[^/]+\.ya?ml$/.test(path)) {
      const name = text.match(/^name:\s*["']?(.+?)["']?\s*$/m)?.[1] ?? basename(path);
      const onBlock = text.match(/^on:\s*([\s\S]*?)(?=^\S)/m)?.[1] ?? text.match(/^on:\s*(.*)$/m)?.[1] ?? "";
      const triggers = ["push", "pull_request", "schedule", "workflow_dispatch", "release", "workflow_call"].filter((t) => new RegExp(`\\b${t}\\b`).test(onBlock));
      const actions = [...new Set([...text.matchAll(/uses:\s*["']?([^\s@"']+)/g)].map((m) => m[1]))].slice(0, 20);
      workflows.push({ path, name: redact(name).slice(0, 120), triggers, actions, mentionsDeploy: /deploy|vercel|netlify|fly(ctl)?|railway|wrangler/i.test(text) });
      out.add({ key: "github_actions", name: "GitHub Actions", category: "ci_cd", vendor: "GitHub", description: "CI/CD workflows in .github/workflows.", docsUrl: "https://docs.github.com/actions" }, {
        detector: "ci", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path, excerpt: excerpt(`name: ${name}`) },
      });
    } else if (path === ".gitlab-ci.yml") {
      out.add({ key: "gitlab_ci", name: "GitLab CI", category: "ci_cd", vendor: "GitLab", description: "GitLab CI pipeline." }, { detector: "ci", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path } });
    } else if (path === "bitbucket-pipelines.yml") {
      out.add({ key: "bitbucket_pipelines", name: "Bitbucket Pipelines", category: "ci_cd", vendor: "Atlassian", description: "Bitbucket pipeline." }, { detector: "ci", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path } });
    } else if (path === ".circleci/config.yml") {
      out.add({ key: "circleci", name: "CircleCI", category: "ci_cd", description: "CircleCI pipeline." }, { detector: "ci", method: "config_file", confidence: "high", classification: "confirmed", evidence: { path } });
    }
  }
  return workflows;
}

// ------------------------------------------------------------------ environment variables
const SOURCE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts|py|vue|svelte|astro)$/;
const PLATFORM_VARS = new Set(["NODE_ENV", "NEXT_RUNTIME", "VERCEL", "VERCEL_ENV", "VERCEL_URL", "VERCEL_REGION", "VERCEL_GIT_COMMIT_SHA", "VERCEL_PROJECT_PRODUCTION_URL", "CI", "PORT", "HOSTNAME", "TZ", "PWD", "HOME"]);
const ENV_TEMPLATE = /(^|\/)\.env\.(example|sample|template|dist|defaults|schema)$|(^|\/)\.env\.[a-z]+\.example$|(^|\/)env\.example$/i;

export function detectEnv(ctx: DetectorContext) {
  const vars = new Map<string, EnvVarRecord>();
  const get = (name: string) => {
    let v = vars.get(name);
    if (!v) {
      v = {
        name,
        documentedIn: [],
        referencedIn: [],
        isPublic: /^(NEXT_PUBLIC_|VITE_|PUBLIC_|REACT_APP_|EXPO_PUBLIC_|NUXT_PUBLIC_)/.test(name),
        looksSecret: /(SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE|API_KEY|_KEY$|^KEY_|DATABASE_URL|DSN|CREDENTIAL|SERVICE_ROLE)/.test(name),
        platformProvided: PLATFORM_VARS.has(name),
      };
      vars.set(name, v);
    }
    return v;
  };
  for (const path of ctx.paths) {
    const text = ctx.files.get(path);
    if (text === undefined) continue;
    if (ENV_TEMPLATE.test(path)) {
      for (const m of text.matchAll(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]{1,80})\s*=/gm)) {
        const v = get(m[1]);
        if (!v.documentedIn.includes(path)) v.documentedIn.push(path);
      }
    } else if (SOURCE_EXT.test(path)) {
      const patterns = [
        /process\.env\.([A-Z][A-Z0-9_]{1,80})\b/g,
        /process\.env\[\s*["']([A-Z][A-Z0-9_]{1,80})["']\s*\]/g,
        /import\.meta\.env\.([A-Z][A-Z0-9_]{1,80})\b/g,
        /Deno\.env\.get\(\s*["']([A-Z][A-Z0-9_]{1,80})["']/g,
        /os\.environ(?:\.get\(|\[)\s*["']([A-Z][A-Z0-9_]{1,80})["']/g,
        /os\.getenv\(\s*["']([A-Z][A-Z0-9_]{1,80})["']/g,
      ];
      for (const re of patterns) {
        for (const m of text.matchAll(re)) {
          const v = get(m[1]);
          if (v.referencedIn.length < 10 && !v.referencedIn.includes(path)) v.referencedIn.push(path);
        }
      }
    }
  }
  return [...vars.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// ------------------------------------------------------------------ database schema
function splitTopLevel(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of body) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

function cleanIdent(s: string) {
  return s.replace(/"/g, "").replace(/`/g, "").trim();
}

function stripSqlComments(sql: string) {
  return sql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
}

export function parseSqlTables(sql: string, path: string, tables: Map<string, DbTable>) {
  const text = stripSqlComments(sql);
  // Statements in order so later DROP/ALTER statements apply to earlier CREATEs.
  const stmtRe = /create\s+table\s+(?:if\s+not\s+exists\s+)?([\w."`]+)\s*\(|drop\s+table\s+(?:if\s+exists\s+)?([\w."`, ]+?)(?:\s+cascade|\s+restrict)?\s*;|alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."`]+)\s+([\s\S]*?);/gi;
  let m: RegExpExecArray | null;
  while ((m = stmtRe.exec(text))) {
    if (m[1]) {
      const full = cleanIdent(m[1]);
      const [schema, name] = full.includes(".") ? full.split(".") : [undefined, full];
      let depth = 1;
      let i = stmtRe.lastIndex;
      const start = i;
      while (i < text.length && depth > 0) {
        if (text[i] === "(") depth++;
        else if (text[i] === ")") depth--;
        i++;
      }
      const body = text.slice(start, i - 1);
      stmtRe.lastIndex = i;
      const columns: DbColumn[] = [];
      const references: string[] = [];
      for (const part of splitTopLevel(body)) {
        const ref = part.match(/references\s+([\w."]+)/i);
        if (ref) references.push(cleanIdent(ref[1]).split(".").pop()!);
        if (/^(constraint|primary\s+key|foreign\s+key|unique|check|exclude|like)\b/i.test(part)) continue;
        const cm = part.match(/^("?[\w]+"?)\s+([\w\s]+?(?:\([^)]*\))?(?:\[\])?)(?:\s+(?:not|null|default|primary|references|unique|check|generated|constraint|collate)\b|$)/i);
        if (cm) columns.push({ name: cleanIdent(cm[1]), type: cm[2].trim().toLowerCase().replace(/\s+/g, " ").slice(0, 60) });
      }
      const key = (schema && schema !== "public" ? `${schema}.` : "") + name;
      tables.set(key, {
        name,
        schema,
        columns,
        source: "sql_migration",
        path,
        references: [...new Set(references)],
        fingerprint: fingerprint(columns.map((c) => `${c.name}:${c.type}`).join("|")),
      });
    } else if (m[2]) {
      for (const raw of m[2].split(",")) {
        const full = cleanIdent(raw);
        const [schema, name] = full.includes(".") ? full.split(".") : [undefined, full];
        tables.delete((schema && schema !== "public" ? `${schema}.` : "") + name);
      }
    } else if (m[3]) {
      const full = cleanIdent(m[3]);
      const [schema, name] = full.includes(".") ? full.split(".") : [undefined, full];
      const key = (schema && schema !== "public" ? `${schema}.` : "") + name;
      const t = tables.get(key);
      if (!t) continue;
      for (const add of m[4].matchAll(/add\s+column\s+(?:if\s+not\s+exists\s+)?("?\w+"?)\s+([\w\s]+?(?:\([^)]*\))?(?:\[\])?)(?=\s*(?:,|$|not|null|default|references|unique|check|generated))/gi)) {
        const col = cleanIdent(add[1]);
        if (!t.columns.some((c) => c.name === col)) t.columns.push({ name: col, type: add[2].trim().toLowerCase().slice(0, 60) });
      }
      for (const drop of m[4].matchAll(/drop\s+column\s+(?:if\s+exists\s+)?("?\w+"?)/gi)) {
        const col = cleanIdent(drop[1]);
        t.columns = t.columns.filter((c) => c.name !== col);
      }
      t.fingerprint = fingerprint(t.columns.map((c) => `${c.name}:${c.type}`).join("|"));
    }
  }
}

function parsePrisma(text: string, path: string, tables: Map<string, DbTable>) {
  const models = [...text.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)];
  const modelNames = new Set(models.map((m) => m[1]));
  for (const m of models) {
    const body = m[2];
    const mapped = body.match(/@@map\(\s*"([^"]+)"\s*\)/)?.[1];
    const columns: DbColumn[] = [];
    const references: string[] = [];
    for (const line of body.split("\n")) {
      const lm = line.trim().match(/^(\w+)\s+([\w]+)(\[\])?(\?)?/);
      if (!lm || line.trim().startsWith("@@") || line.trim().startsWith("//")) continue;
      if (modelNames.has(lm[2])) {
        references.push(lm[2]);
        continue;
      }
      columns.push({ name: lm[1], type: `${lm[2]}${lm[3] ?? ""}${lm[4] ?? ""}`.toLowerCase() });
    }
    const name = mapped ?? m[1];
    tables.set(name, { name, columns, source: "prisma", path, references: [...new Set(references)], fingerprint: fingerprint(columns.map((c) => `${c.name}:${c.type}`).join("|")) });
  }
}

function parseDrizzle(text: string, path: string, tables: Map<string, DbTable>) {
  for (const m of text.matchAll(/(?:pg|mysql|sqlite)Table\(\s*["'`]([\w]+)["'`]\s*,\s*\{([\s\S]*?)\}\s*(?:,|\))/g)) {
    const columns: DbColumn[] = [];
    const references: string[] = [];
    for (const c of m[2].matchAll(/(\w+)\s*:\s*(\w+)\(\s*["'`]?([\w]*)["'`]?/g)) {
      columns.push({ name: c[3] || c[1], type: c[2].toLowerCase() });
    }
    for (const r of m[2].matchAll(/references\(\s*\(\)\s*=>\s*(\w+)\./g)) references.push(r[1]);
    tables.set(m[1], { name: m[1], columns, source: "drizzle", path, references, fingerprint: fingerprint(columns.map((c) => `${c.name}:${c.type}`).join("|")) });
  }
}

export function detectDatabase(ctx: DetectorContext, out: FindingCollector) {
  const tables = new Map<string, DbTable>();
  const migrationFiles = ctx.paths.filter((p) => /(^|\/)migrations?\//i.test(p) && /\.(sql|ts|js)$/.test(p)).sort();
  const sqlFiles = ctx.paths.filter((p) => p.endsWith(".sql")).sort();
  for (const p of sqlFiles) parseSqlTables(ctx.files.get(p) ?? "", p, tables);
  for (const p of ctx.paths.filter((p) => p.endsWith(".prisma"))) parsePrisma(ctx.files.get(p) ?? "", p, tables);
  for (const p of ctx.paths.filter((p) => /\.(ts|js)$/.test(p) && /(?:pg|mysql|sqlite)Table\(/.test(ctx.files.get(p) ?? ""))) parseDrizzle(ctx.files.get(p) ?? "", p, tables);

  if (ctx.paths.some((p) => p.startsWith("supabase/migrations/"))) {
    out.add(TECH_BY_KEY.get("supabase")!, { detector: "database", method: "file_presence", confidence: "high", classification: "confirmed", evidence: { path: ctx.paths.find((p) => p.startsWith("supabase/migrations/"))! } });
  }
  if (sqlFiles.length && [...tables.values()].some((t) => t.source === "sql_migration")) {
    const sample = sqlFiles.find((p) => /create\s+table/i.test(ctx.files.get(p) ?? ""));
    if (sample && /\b(jsonb|timestamptz|uuid|serial|bigserial|gen_random_uuid|row level security)\b/i.test(ctx.files.get(sample) ?? "")) {
      out.add({ key: "postgresql", name: "PostgreSQL", category: "database", description: "PostgreSQL dialect detected in SQL migrations." }, {
        detector: "database", method: "schema_parse", confidence: "medium", classification: "inferred", evidence: { path: sample },
      });
    }
  }
  return { tables: [...tables.values()].sort((a, b) => a.name.localeCompare(b.name)), migrationFiles };
}

// ------------------------------------------------------------------ routes
const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

function appRoutePath(segments: string[]): string {
  const visible = segments.filter((s) => !(s.startsWith("(") && s.endsWith(")")) && !s.startsWith("@"));
  return "/" + visible.join("/");
}

export function detectRoutes(ctx: DetectorContext) {
  const routes: RouteRecord[] = [];
  for (const path of ctx.paths) {
    const text = ctx.files.get(path) ?? "";
    const app = path.match(/^(?:src\/)?app\/(.*?)(?:\/)?(route|page)\.(tsx|ts|jsx|js|mdx)$/) ?? path.match(/^(?:src\/)?app\/()(route|page)\.(tsx|ts|jsx|js|mdx)$/);
    if (app) {
      const segments = app[1] ? app[1].split("/") : [];
      const routePath = appRoutePath(segments);
      if (app[2] === "route") {
        const methods = HTTP_METHODS.filter((mth) => new RegExp(`export\\s+(?:async\\s+)?(?:function\\s+${mth}\\b|const\\s+${mth}\\b)|export\\s*\\{[^}]*\\b${mth}\\b`).test(text));
        routes.push({ path: routePath, methods, file: path, kind: "api", router: "app" });
      } else {
        routes.push({ path: routePath, methods: ["GET"], file: path, kind: "page", router: "app" });
      }
      continue;
    }
    const pages = path.match(/^(?:src\/)?pages\/(.*)\.(tsx|ts|jsx|js)$/);
    if (pages) {
      const rel = pages[1];
      if (/^_(app|document|error)$/.test(rel)) continue;
      const routePath = "/" + rel.replace(/\/?index$/, "");
      if (rel.startsWith("api/")) {
        routes.push({ path: routePath, methods: [], file: path, kind: "api", router: "pages" });
      } else {
        routes.push({ path: routePath === "/" ? "/" : routePath, methods: ["GET"], file: path, kind: "page", router: "pages" });
      }
      continue;
    }
    if (/\.(ts|tsx|js|jsx)$/.test(path) && /^\s*["']use server["']/.test(text)) {
      routes.push({ path: `server action module`, methods: [], file: path, kind: "server_action", router: "app" });
    }
  }
  return routes.sort((a, b) => a.kind.localeCompare(b.kind) || a.path.localeCompare(b.path));
}

// ------------------------------------------------------------------ docs
export function detectDocs(ctx: DetectorContext) {
  const docs: DocRecord[] = [];
  for (const path of ctx.paths) {
    if (!/\.(md|mdx|markdown|txt)$/i.test(path) && !/^README$/i.test(basename(path))) continue;
    const name = basename(path).toUpperCase();
    const inDocs = /^docs?\//i.test(path);
    let kind: DocRecord["kind"] | null = null;
    if (name.startsWith("README")) kind = "readme";
    else if (name === "CLAUDE.MD") kind = "claude";
    else if (name === "AGENTS.MD") kind = "agents";
    else if (name.startsWith("ARCHITECTURE")) kind = "architecture";
    else if (name.startsWith("DEPLOY")) kind = "deployment";
    else if (name.startsWith("SECURITY")) kind = "security";
    else if (name.startsWith("CONTRIBUTING")) kind = "contributing";
    else if (name.startsWith("CHANGELOG")) kind = "changelog";
    else if (inDocs) kind = "other";
    if (!kind) continue;
    if (path.split("/").length > 3 && kind === "readme") continue; // nested package READMEs are noise
    const text = ctx.files.get(path) ?? "";
    const headings = [...text.matchAll(/^#{1,3}\s+(.+)$/gm)].map((m) => redact(m[1]).slice(0, 100)).slice(0, 30);
    docs.push({
      path,
      kind,
      headings,
      fingerprint: fingerprint(text),
      mentions: {
        deployment: /\bdeploy(ment|ing)?\b/i.test(text),
        recovery: /\b(recover(y)?|restore|disaster)\b/i.test(text),
        backup: /\bback\s?ups?\b/i.test(text),
        environment: /\b(environment variables?|\.env|env vars?)\b/i.test(text),
      },
    });
  }
  return docs.sort((a, b) => a.path.localeCompare(b.path));
}

// ------------------------------------------------------------------ source patterns
const HOST_PATTERNS: { host: RegExp; key: string }[] = [
  { host: /api\.openai\.com/, key: "openai" },
  { host: /api\.anthropic\.com/, key: "anthropic" },
  { host: /generativelanguage\.googleapis\.com/, key: "google_ai" },
  { host: /openrouter\.ai\/api/, key: "openrouter" },
  { host: /api\.stripe\.com/, key: "stripe" },
  { host: /api\.resend\.com/, key: "resend" },
  { host: /hooks\.slack\.com|slack\.com\/api/, key: "slack_api" },
  { host: /api\.github\.com/, key: "github_api" },
  { host: /api\.twilio\.com/, key: "twilio" },
];

export function detectSourcePatterns(ctx: DetectorContext, out: FindingCollector) {
  for (const path of ctx.paths) {
    if (!SOURCE_EXT.test(path)) continue;
    const text = ctx.files.get(path) ?? "";
    for (const { host, key } of HOST_PATTERNS) {
      const m = text.match(host);
      if (m) {
        const def = TECH_BY_KEY.get(key)!;
        out.add(def, {
          detector: "source_patterns", method: "source_pattern", confidence: "medium", classification: "inferred",
          evidence: { path, excerpt: excerpt(m[0]), line: lineOf(text, m[0]) },
        });
      }
    }
  }
}
