// NX Graph: builds an architecture graph from a Blueprint.
// Nodes come only from detected components. Edges are added only when the
// repository supports them; edges reasoned from indirect evidence are marked
// "inferred" and drawn dashed in the UI.

import type { Blueprint, Confidence, Evidence, EvidenceClass, FindingCategory, TechnologyFinding } from "./types";

export type NodeCategory =
  | "frontend" | "backend" | "database" | "auth" | "payments" | "email" | "ai_provider"
  | "external_api" | "storage" | "hosting" | "ci_cd" | "background_jobs" | "monitoring"
  | "analytics" | "cache";

export interface GraphNode {
  id: string;
  label: string;
  category: NodeCategory;
  technology?: string;
  description: string;
  confidence: Confidence;
  classification: EvidenceClass;
  evidence: Evidence[];
  docsUrl?: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  classification: "evidence" | "inferred";
  evidence: Evidence[];
}

export interface ArchitectureGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

const SERVICE_CATEGORIES: Partial<Record<FindingCategory, NodeCategory>> = {
  database: "database",
  auth: "auth",
  payments: "payments",
  email: "email",
  ai_provider: "ai_provider",
  external_api: "external_api",
  storage: "storage",
  hosting: "hosting",
  ci_cd: "ci_cd",
  background_jobs: "background_jobs",
  monitoring: "monitoring",
  analytics: "analytics",
  cache: "cache",
};

// Libraries that orchestrate other providers rather than being a provider themselves.
const LIBRARY_ONLY = new Set(["vercel_ai_sdk", "langchain", "react_email", "nodemailer", "postgres", "mysql", "sqlite", "redis", "bullmq"]);

export const CATEGORY_COLUMN: Record<NodeCategory, number> = {
  ci_cd: 0, hosting: 0,
  frontend: 1,
  backend: 2,
  auth: 3, database: 3, cache: 3, storage: 3,
  payments: 4, email: 4, ai_provider: 4, external_api: 4, background_jobs: 4, monitoring: 4, analytics: 4,
};

export const CATEGORY_LABEL: Record<NodeCategory, string> = {
  frontend: "Frontend", backend: "Backend", database: "Database", auth: "Authentication",
  payments: "Payments", email: "Email", ai_provider: "AI provider", external_api: "External API",
  storage: "File storage", hosting: "Hosting", ci_cd: "CI/CD", background_jobs: "Background jobs",
  monitoring: "Monitoring", analytics: "Analytics", cache: "Cache",
};

function nodeFromFinding(f: TechnologyFinding, category: NodeCategory): GraphNode {
  return {
    id: f.key,
    label: f.name,
    category,
    technology: f.technology,
    description: f.description ?? "",
    confidence: f.confidence,
    classification: f.classification,
    evidence: f.evidence.slice(0, 5),
    docsUrl: f.docsUrl,
  };
}

export function buildGraph(b: Blueprint): ArchitectureGraph {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const addEdge = (source: string, target: string, label: string, classification: GraphEdge["classification"], evidence: Evidence[]) => {
    if (!nodes.some((n) => n.id === source) || !nodes.some((n) => n.id === target)) return;
    const id = `${source}->${target}`;
    if (edges.some((e) => e.id === id)) return;
    edges.push({ id, source, target, label, classification, evidence: evidence.slice(0, 3) });
  };

  const uiFrameworks = b.technologies.filter((t) => t.category === "framework" && ["nextjs", "react", "vue", "nuxt", "svelte", "sveltekit", "remix", "astro"].includes(t.technology));
  const serverFrameworks = b.technologies.filter((t) => t.category === "framework" && ["express", "fastify", "hono"].includes(t.technology));
  const pages = b.routes.filter((r) => r.kind === "page");
  const apis = b.routes.filter((r) => r.kind === "api" || r.kind === "server_action");

  const primaryUi = uiFrameworks.find((t) => t.technology !== "react") ?? uiFrameworks[0];
  if (primaryUi || pages.length) {
    nodes.push({
      id: "app:frontend",
      label: primaryUi ? `${primaryUi.name} frontend` : "Web frontend",
      category: "frontend",
      technology: primaryUi?.technology,
      description: `${pages.length} page route(s) detected.`,
      confidence: "high",
      classification: "confirmed",
      evidence: primaryUi ? primaryUi.evidence.slice(0, 2) : pages.slice(0, 2).map((p) => ({ path: p.file })),
    });
  }
  if (apis.length || serverFrameworks.length) {
    nodes.push({
      id: "app:backend",
      label: apis.some((a) => a.router === "app") && primaryUi?.technology === "nextjs" ? "Next.js server (API routes)" : serverFrameworks[0] ? `${serverFrameworks[0].name} server` : "Server / API",
      category: "backend",
      description: `${apis.filter((a) => a.kind === "api").length} API route(s) and ${apis.filter((a) => a.kind === "server_action").length} server action module(s) detected.`,
      confidence: "high",
      classification: "confirmed",
      evidence: apis.slice(0, 4).map((a) => ({ path: a.file, excerpt: a.kind === "api" ? `${a.methods.join(",") || "handler"} ${a.path}` : "use server" })),
    });
  }

  for (const f of b.technologies) {
    const cat = SERVICE_CATEGORIES[f.category];
    if (!cat || LIBRARY_ONLY.has(f.technology)) continue;
    // A Supabase project also provides auth; avoid two nodes for the same vendor
    // unless auth helpers are actually used (supabase_auth is its own finding).
    nodes.push(nodeFromFinding(f, cat));
  }

  const hasBackend = nodes.some((n) => n.id === "app:backend");
  const caller = hasBackend ? "app:backend" : "app:frontend";
  const hasFrontend = nodes.some((n) => n.id === "app:frontend");

  if (hasFrontend && hasBackend) {
    addEdge("app:frontend", "app:backend", "calls", "evidence", apis.slice(0, 2).map((a) => ({ path: a.file })));
  }

  for (const n of nodes) {
    if (n.id.startsWith("app:")) continue;
    const cls: GraphEdge["classification"] = n.classification === "confirmed" ? "evidence" : "inferred";
    switch (n.category) {
      case "database":
      case "cache":
      case "storage":
      case "email":
      case "ai_provider":
      case "external_api":
      case "background_jobs":
        if (n.technology === "vercel_cron") {
          const host = nodes.find((x) => x.category === "hosting" && x.technology === "vercel");
          if (host && hasBackend) addEdge(host.id, "app:backend", "scheduled invocation", "evidence", n.evidence);
        } else {
          addEdge(caller, n.id, n.category === "database" ? "reads/writes" : "uses", cls, n.evidence);
        }
        break;
      case "auth":
        if (hasFrontend) addEdge("app:frontend", n.id, "signs in via", cls, n.evidence);
        if (hasBackend) addEdge("app:backend", n.id, "verifies sessions", cls, n.evidence);
        break;
      case "payments": {
        addEdge(caller, n.id, "creates checkout / API calls", cls, n.evidence);
        const webhook = b.routes.find((r) => r.kind === "api" && /webhook/i.test(r.path) && (n.technology ? r.path.toLowerCase().includes(n.technology) || /stripe|billing|payment/i.test(r.path) : true));
        if (webhook && hasBackend) addEdge(n.id, "app:backend", "webhook", "evidence", [{ path: webhook.file, excerpt: `${webhook.methods.join(",")} ${webhook.path}` }]);
        break;
      }
      case "monitoring":
      case "analytics":
        if (hasFrontend) addEdge("app:frontend", n.id, "reports to", cls, n.evidence);
        break;
      case "hosting":
        if (hasFrontend) addEdge(n.id, "app:frontend", "hosts", n.classification === "confirmed" ? "inferred" : "inferred", n.evidence);
        break;
      case "ci_cd": {
        const deploy = b.workflows.find((w) => w.mentionsDeploy);
        const host = nodes.find((x) => x.category === "hosting");
        if (deploy && host) addEdge(n.id, host.id, "deploys to", "inferred", [{ path: deploy.path, excerpt: deploy.name }]);
        else if (hasFrontend) addEdge(n.id, "app:frontend", "builds / tests", "inferred", n.evidence);
        break;
      }
    }
  }

  // ORMs annotate the database edge rather than appearing as separate services.
  const orm = b.technologies.find((t) => t.category === "orm");
  if (orm) {
    for (const e of edges) {
      const target = nodes.find((n) => n.id === e.target);
      if (target?.category === "database") e.label = `reads/writes via ${orm.name}`;
    }
  }
  return { nodes, edges };
}

/** Deterministic column layout used when no saved layout exists. */
export function autoLayout(graph: ArchitectureGraph): Record<string, { x: number; y: number }> {
  const columns = new Map<number, GraphNode[]>();
  for (const n of graph.nodes) {
    const col = CATEGORY_COLUMN[n.category];
    columns.set(col, [...(columns.get(col) ?? []), n]);
  }
  const positions: Record<string, { x: number; y: number }> = {};
  for (const [col, list] of columns) {
    const sorted = [...list].sort((a, b) => a.category.localeCompare(b.category) || a.label.localeCompare(b.label));
    const total = sorted.length;
    sorted.forEach((n, i) => {
      positions[n.id] = { x: col * 290, y: (i - (total - 1) / 2) * 110 };
    });
  }
  return positions;
}
