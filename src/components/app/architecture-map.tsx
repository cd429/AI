"use client";

import {
  Background, Controls, ReactFlow, ReactFlowProvider, Handle, Position, MarkerType,
  useEdgesState, useNodesInitialized, useNodesState, useReactFlow, type Edge, type Node, type NodeProps,
} from "@xyflow/react";
import { toPng, toSvg } from "html-to-image";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  Bot, Boxes, Cloud, Cpu, CreditCard, Database, Download, Expand, GitBranch, HardDrive, KeyRound, LayoutTemplate,
  Mail, Minimize, Plug, RotateCcw, Search, Server, Timer, Activity, BarChart3, Zap, X,
} from "lucide-react";
import type { ArchitectureGraph, GraphNode, NodeCategory } from "@/engine/graph";
import { CATEGORY_LABEL } from "@/engine/graph";
import { saveLayoutAction, resetLayoutAction } from "@/app/(app)/app/applications/actions";
import { Badge, EvidenceBadge, SeverityBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FindingReview } from "./finding-review";
import { cn } from "@/lib/utils";

const ICONS: Record<NodeCategory, typeof Boxes> = {
  frontend: LayoutTemplate, backend: Server, database: Database, auth: KeyRound, payments: CreditCard, email: Mail,
  ai_provider: Bot, external_api: Plug, storage: HardDrive, hosting: Cloud, ci_cd: GitBranch, background_jobs: Timer,
  monitoring: Activity, analytics: BarChart3, cache: Zap,
};
const COLORS: Record<NodeCategory, string> = {
  frontend: "#628bff", backend: "#7c8cff", database: "#22d3ee", auth: "#f59e0b", payments: "#22c55e", email: "#a78bfa",
  ai_provider: "#f472b6", external_api: "#94a3b8", storage: "#38bdf8", hosting: "#e2e8f0", ci_cd: "#cbd5e1",
  background_jobs: "#fb923c", monitoring: "#ef4444", analytics: "#14b8a6", cache: "#eab308",
};

type NodeData = { node: GraphNode; dim: boolean; rejected: boolean; confirmed: boolean };

function ArchNode({ data, selected }: NodeProps<Node<NodeData>>) {
  const n = data.node;
  const Icon = ICONS[n.category] ?? Cpu;
  return (
    <div
      className={cn(
        "w-[210px] rounded-md border bg-surface px-3 py-2 text-left shadow-sm transition-opacity",
        selected ? "border-accent ring-2 ring-accent/30" : "border-border",
        data.dim && "opacity-25",
        data.rejected && "opacity-40 line-through",
        n.classification === "inferred" && !data.confirmed && "border-dashed",
      )}
    >
      <Handle type="target" position={Position.Left} className="!size-1.5 !border-0 !bg-border-strong" />
      <div className="flex items-center gap-2">
        <span className="flex size-6 items-center justify-center rounded" style={{ background: `${COLORS[n.category]}22`, color: COLORS[n.category] }}><Icon className="size-3.5" /></span>
        <div className="min-w-0">
          <div className="truncate text-[12px] font-medium text-fg">{n.label}</div>
          <div className="text-[10px] uppercase tracking-wide text-fg-3">{CATEGORY_LABEL[n.category]}{n.classification === "inferred" && !data.confirmed ? " · inferred" : ""}</div>
        </div>
      </div>
      <Handle type="source" position={Position.Right} className="!size-1.5 !border-0 !bg-border-strong" />
    </div>
  );
}
const nodeTypes = { arch: ArchNode };

export interface RiskLite { id: string; title: string; severity: "informational" | "low" | "moderate" | "high" | "critical"; evidence: { path: string }[] }
export interface OwnershipLite { service_key: string; account_owner: string | null; dashboard_url: string | null; recovery_notes: string | null; responsible_person: string | null }

function Inner({ appId, graph, initialPositions, autoPositions, reviews, risks, ownership, canEdit, appName }: {
  appId: string; appName: string; graph: ArchitectureGraph; initialPositions: Record<string, { x: number; y: number }>; autoPositions: Record<string, { x: number; y: number }>;
  reviews: Record<string, "user_confirmed" | "rejected">; risks: RiskLite[]; ownership: OwnershipLite[]; canEdit: boolean;
}) {
  const flow = useReactFlow();
  const wrapper = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [hidden, setHidden] = useState<Set<NodeCategory>>(new Set());
  const [fullscreen, setFullscreen] = useState(false);
  const [saving, startSave] = useTransition();
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const categories = useMemo(() => [...new Set(graph.nodes.map((n) => n.category))], [graph]);

  const buildNodes = useCallback(
    (positions: Record<string, { x: number; y: number }>): Node<NodeData>[] =>
      graph.nodes.map((n) => ({
        id: n.id,
        type: "arch",
        position: positions[n.id] ?? autoPositions[n.id] ?? { x: 0, y: 0 },
        data: { node: n, dim: false, rejected: reviews[n.id] === "rejected", confirmed: reviews[n.id] === "user_confirmed" },
      })),
    [graph, autoPositions, reviews],
  );
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<NodeData>>(buildNodes(initialPositions));
  const baseEdges: Edge[] = useMemo(
    () =>
      graph.edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
        animated: false,
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: "var(--border-strong)" },
        style: { stroke: e.classification === "inferred" ? "var(--text-3)" : "var(--accent)", strokeWidth: 1.4, strokeDasharray: e.classification === "inferred" ? "5 4" : undefined },
        data: { classification: e.classification },
      })),
    [graph],
  );
  const [edges, setEdges] = useEdgesState<Edge>(baseEdges);

  useEffect(() => {
    const q = query.trim().toLowerCase();
    setNodes((ns) => ns.map((n) => ({ ...n, hidden: hidden.has(n.data.node.category), data: { ...n.data, dim: !!q && !`${n.data.node.label} ${n.data.node.category}`.toLowerCase().includes(q) } })));
    setEdges(baseEdges.map((e) => {
      const s = graph.nodes.find((n) => n.id === e.source);
      const t = graph.nodes.find((n) => n.id === e.target);
      // Edge labels only for the selected component, to keep the map readable.
      const focus = !!selected && (e.source === selected || e.target === selected);
      return { ...e, label: focus ? e.label : undefined, hidden: (!!s && hidden.has(s.category)) || (!!t && hidden.has(t.category)) };
    }));
  }, [query, hidden, setNodes, setEdges, baseEdges, graph, selected]);

  // Fit the whole map once node sizes are known (fitView on mount runs too early).
  const initialized = useNodesInitialized();
  useEffect(() => {
    if (initialized) requestAnimationFrame(() => flow.fitView({ padding: 0.15 }));
  }, [initialized, flow]);

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const persist = () => {
    if (!canEdit) return;
    const positions = Object.fromEntries(flow.getNodes().map((n) => [n.id, n.position]));
    startSave(async () => {
      await saveLayoutAction(appId, positions);
      setSavedAt(new Date().toLocaleTimeString());
    });
  };

  const autoArrange = () => {
    setNodes(buildNodes(autoPositions));
    if (canEdit) startSave(async () => { await resetLayoutAction(appId); setSavedAt(null); });
    setTimeout(() => flow.fitView({ padding: 0.2 }), 50);
  };

  const exportImage = async (kind: "png" | "svg") => {
    const el = wrapper.current?.querySelector(".react-flow") as HTMLElement | null;
    if (!el) return;
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#090d14";
    const filter = (node: HTMLElement) => !(node.classList?.contains("react-flow__controls") || node.classList?.contains("react-flow__minimap") || node.classList?.contains("react-flow__panel"));
    const dataUrl = kind === "png" ? await toPng(el, { backgroundColor: bg, filter, pixelRatio: 2 }) : await toSvg(el, { backgroundColor: bg, filter });
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${appName.replace(/[^\w-]+/g, "-").toLowerCase()}-architecture.${kind}`;
    a.click();
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else wrapper.current?.requestFullscreen();
  };

  const sel = graph.nodes.find((n) => n.id === selected) ?? null;
  const connected = sel ? graph.edges.filter((e) => e.source === sel.id || e.target === sel.id) : [];
  const own = sel?.technology ? ownership.find((o) => o.service_key === sel.technology) : undefined;
  const relatedRisks = sel ? risks.filter((r) => r.evidence.some((ev) => sel.evidence.some((x) => x.path === ev.path)) || r.title.toLowerCase().includes(sel.label.toLowerCase())) : [];

  return (
    <div ref={wrapper} className={cn("relative flex flex-col rounded-lg border border-border bg-bg-2", fullscreen ? "h-screen" : "h-[calc(100vh-220px)] min-h-[520px]")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-2 size-3.5 text-fg-3" />
          <input aria-label="Search components" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search components" className="h-8 w-48 rounded-md border border-border bg-surface pl-7 pr-2 text-xs" />
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Category filters">
          {categories.map((c) => (
            <button key={c} aria-pressed={!hidden.has(c)} onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(c)) n.delete(c); else n.add(c); return n; })}
              className={cn("rounded border px-1.5 py-0.5 text-[11px]", hidden.has(c) ? "border-border text-fg-3 line-through" : "border-transparent text-fg")} style={hidden.has(c) ? undefined : { background: `${COLORS[c]}22` }}>
              {CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <span className="mr-2 hidden text-[11px] text-fg-3 sm:inline">{saving ? "Saving layout…" : savedAt ? `Layout saved ${savedAt}` : canEdit ? "Drag nodes to save a layout" : ""}</span>
          <Button size="sm" variant="ghost" onClick={autoArrange} title="Automatic layout"><RotateCcw />Auto layout</Button>
          <Button size="sm" variant="ghost" onClick={() => exportImage("png")}><Download />PNG</Button>
          <Button size="sm" variant="ghost" onClick={() => exportImage("svg")}><Download />SVG</Button>
          <Button size="sm" variant="ghost" onClick={toggleFullscreen} aria-label={fullscreen ? "Exit full screen" : "Full screen"}>{fullscreen ? <Minimize /> : <Expand />}</Button>
        </div>
      </div>
      <div className="relative flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onNodeClick={(_, n) => setSelected(n.id)}
            onPaneClick={() => setSelected(null)}
            onNodeDragStop={persist}
            nodesDraggable
            nodesConnectable={false}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            minZoom={0.2}
            maxZoom={2}
            proOptions={{ hideAttribution: false }}
          >
            <Background gap={24} color="var(--border)" />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
        {sel && (
          <aside className="absolute inset-y-0 right-0 z-10 w-full max-w-sm overflow-y-auto border-l border-border bg-surface p-4 sm:static sm:w-80" aria-label="Component details">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <div className="text-[10px] uppercase tracking-wide text-fg-3">{CATEGORY_LABEL[sel.category]}</div>
                <h2 className="text-base font-semibold">{sel.label}</h2>
              </div>
              <button onClick={() => setSelected(null)} aria-label="Close details" className="text-fg-3 hover:text-fg"><X className="size-4" /></button>
            </div>
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              <EvidenceBadge classification={reviews[sel.id] ?? sel.classification} />
              <Badge tone="outline">confidence: {sel.confidence}</Badge>
              {sel.id.startsWith("tech:") && <FindingReview appId={appId} findingKey={sel.id} status={reviews[sel.id]} canReview={canEdit} />}
            </div>
            {sel.description && <p className="mb-3 text-sm text-fg-2">{sel.description}</p>}
            <h3 className="mb-1 text-xs font-medium text-fg-3">Repository evidence</h3>
            <ul className="mb-3 space-y-1">
              {sel.evidence.length ? sel.evidence.map((e, i) => <li key={i} className="font-mono text-[11px]"><span className="text-fg">{e.path}{e.line ? `:${e.line}` : ""}</span>{e.excerpt && <span className="block text-fg-3">{e.excerpt}</span>}</li>) : <li className="text-xs text-fg-3">No direct evidence recorded.</li>}
            </ul>
            <h3 className="mb-1 text-xs font-medium text-fg-3">Connected components</h3>
            <ul className="mb-3 space-y-1 text-xs">
              {connected.length ? connected.map((e) => {
                const other = graph.nodes.find((n) => n.id === (e.source === sel.id ? e.target : e.source));
                return <li key={e.id} className="flex items-center gap-1.5"><span className="text-fg-3">{e.source === sel.id ? "→" : "←"}</span>{other?.label}<span className="text-fg-3">({e.label}{e.classification === "inferred" ? ", inferred" : ""})</span></li>;
              }) : <li className="text-fg-3">None</li>}
            </ul>
            <h3 className="mb-1 text-xs font-medium text-fg-3">Known operational risks</h3>
            <ul className="mb-3 space-y-1">{relatedRisks.length ? relatedRisks.map((r) => <li key={r.id} className="flex items-start gap-1.5 text-xs"><SeverityBadge severity={r.severity} /><span>{r.title}</span></li>) : <li className="text-xs text-fg-3">None linked</li>}</ul>
            <h3 className="mb-1 text-xs font-medium text-fg-3">User-entered information</h3>
            {own ? (
              <dl className="mb-3 space-y-1 text-xs">
                {own.account_owner && <div><dt className="inline text-fg-3">Account owner: </dt><dd className="inline">{own.account_owner}</dd></div>}
                {own.responsible_person && <div><dt className="inline text-fg-3">Responsible: </dt><dd className="inline">{own.responsible_person}</dd></div>}
                {own.dashboard_url && <div><dt className="inline text-fg-3">Dashboard: </dt><dd className="inline"><a className="text-accent" href={own.dashboard_url} target="_blank" rel="noopener noreferrer nofollow">{new URL(own.dashboard_url).host}</a></dd></div>}
                {own.recovery_notes && <div><dt className="text-fg-3">Recovery notes</dt><dd className="whitespace-pre-wrap">{own.recovery_notes}</dd></div>}
              </dl>
            ) : <p className="mb-3 text-xs text-fg-3">Nothing recorded. Add ownership in the Blueprint.</p>}
            {sel.docsUrl && <a href={sel.docsUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-accent hover:underline">Official documentation ↗</a>}
          </aside>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-4 border-t border-border px-3 py-1.5 text-[11px] text-fg-3">
        <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-6 bg-accent" />supported by repository evidence</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-6 border-t border-dashed border-fg-3" />inferred</span>
        <span>Dashed node border = inferred component</span>
      </div>
    </div>
  );
}

export function ArchitectureMap(props: Parameters<typeof Inner>[0]) {
  return (
    <ReactFlowProvider>
      <Inner {...props} />
    </ReactFlowProvider>
  );
}
