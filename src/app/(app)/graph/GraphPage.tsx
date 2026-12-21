"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { useApi } from "@/components/hooks";
import { useApp } from "@/components/AppContext";
import { ErrorNote, Spinner } from "@/components/ui";

type Node = { key: string; type: string; id: string; label: string; detail?: string };
type Edge = { id: string; from: string; to: string; rel: string; evidence_record_id: string | null; evidence_title: string | null; rationale: string; method: string; reviewed: boolean; created_at: string };
const COLORS: Record<string, string> = { event: "var(--cyan)", record: "var(--lavender)", source: "var(--teal)", topic: "var(--amber)", place: "var(--coast)" };
const RING: Record<string, number> = { event: 0, topic: 1, place: 1, source: 2, record: 3 };

/** Deterministic layout: node type decides the ring, sorted key decides the angle. Stable across reloads and selections. */
function layout(nodes: Node[]) {
  const byRing = new Map<number, Node[]>();
  for (const n of [...nodes].sort((a, b) => a.key.localeCompare(b.key))) {
    const r = RING[n.type] ?? 3;
    byRing.set(r, [...(byRing.get(r) ?? []), n]);
  }
  const pos = new Map<string, { x: number; y: number }>();
  for (const [r, ns] of byRing) {
    const rad = r === 0 && ns.length === 1 ? 0 : 90 + r * 130;
    ns.forEach((n, i) => {
      const a = (i / ns.length) * Math.PI * 2 + r * 0.4;
      pos.set(n.key, { x: Math.cos(a) * rad, y: Math.sin(a) * rad });
    });
  }
  return pos;
}

export function GraphPage() {
  const { setSelection } = useApp();
  const { data, error, loading, reload } = useApi<{ nodes: Node[]; edges: Edge[]; capped: boolean }>("/api/graph?limit=100");
  const [sel, setSel] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [rels, setRels] = useState<Set<string>>(new Set());
  const [view, setView] = useState<"graph" | "table">("graph");
  const [vb, setVb] = useState({ x: -560, y: -560, w: 1120, h: 1120 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const nodes = (data?.nodes ?? []).filter((n) => !hidden.has(n.key));
  const allRels = [...new Set((data?.edges ?? []).map((e) => e.rel))].sort();
  const edges = (data?.edges ?? []).filter((e) => !hidden.has(e.from) && !hidden.has(e.to) && (!rels.size || rels.has(e.rel)));
  const pos = useMemo(() => layout(data?.nodes ?? []), [data]);
  const fit = useMemo(() => {
    const ps = [...pos.values()];
    if (!ps.length) return { x: -300, y: -300, w: 600, h: 600 };
    const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
    const pad = 90;
    const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, w = Math.max(...xs) - x0 + pad, h = Math.max(...ys) - y0 + pad;
    const s = Math.max(w, h);
    return { x: x0 - (s - w) / 2, y: y0 - (s - h) / 2, w: s, h: s };
  }, [pos]);
  useEffect(() => setVb(fit), [fit]);
  const selNode = nodes.find((n) => n.key === sel);
  const selEdges = edges.filter((e) => e.from === sel || e.to === sel);
  const zoom = (f: number) => setVb((v) => ({ x: v.x + (v.w * (1 - f)) / 2, y: v.y + (v.h * (1 - f)) / 2, w: v.w * f, h: v.h * f }));
  const label = (k: string) => data?.nodes.find((n) => n.key === k)?.label ?? k;
  return (
    <div className="page" style={{ maxWidth: 1400 }}>
      <div className="page-head">
        <div><h1>Graph</h1><p>How events, records, sources and topics connect. Every link names the record that supports it.</p></div>
        <span className="spacer" />
        <div className="row" role="group" aria-label="View"><button className={`btn sm ${view === "graph" ? "primary" : ""}`} aria-pressed={view === "graph"} onClick={() => setView("graph")}>Graph</button><button className={`btn sm ${view === "table" ? "primary" : ""}`} aria-pressed={view === "table"} onClick={() => setView("table")}>Table</button></div>
      </div>
      {loading && !data && <Spinner />}
      {Boolean(error) && <ErrorNote error={error} onRetry={reload} />}
      {data && (
        <>
          <div className="row" style={{ marginBottom: 10 }} role="group" aria-label="Filter by relationship">
            <span className="meta">Relationships:</span>
            {allRels.map((r) => <button key={r} className={`btn sm ${rels.has(r) ? "primary" : ""}`} aria-pressed={rels.has(r)} onClick={() => setRels((s) => { const n = new Set(s); if (n.has(r)) n.delete(r); else n.add(r); return n; })}>{r}</button>)}
            {hidden.size > 0 && <button className="btn sm ghost" onClick={() => setHidden(new Set())}>Restore {hidden.size} hidden</button>}
            {data.capped && <span className="meta">Showing the first 100 nodes.</span>}
          </div>
          {view === "graph" ? (
            <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1fr) 340px", alignItems: "start" }}>
              <div className="graph-wrap">
                <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="group" aria-label={`Relationship graph with ${nodes.length} nodes and ${edges.length} links. Use the table view for a full list.`}
                  onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; (e.currentTarget as SVGElement).setPointerCapture(e.pointerId); }}
                  onPointerMove={(e) => { if (!drag.current) return; const r = (e.currentTarget as SVGElement).getBoundingClientRect(); const k = vb.w / r.width; setVb((v) => ({ ...v, x: v.x - (e.clientX - drag.current!.x) * k, y: v.y - (e.clientY - drag.current!.y) * k })); drag.current = { x: e.clientX, y: e.clientY }; }}
                  onPointerUp={() => { drag.current = null; }}
                  onWheel={(e) => zoom(e.deltaY > 0 ? 1.1 : 0.9)}>
                  {edges.map((e) => {
                    const a = pos.get(e.from), b = pos.get(e.to);
                    if (!a || !b) return null;
                    const on = sel && (e.from === sel || e.to === sel);
                    return <line key={e.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={on ? "var(--cyan)" : "var(--sep)"} strokeWidth={on ? 2.5 : 1.2} strokeDasharray={e.reviewed ? undefined : "5 4"} />;
                  })}
                  {nodes.map((n) => {
                    const p = pos.get(n.key)!;
                    const on = sel === n.key;
                    return (
                      <g key={n.key} transform={`translate(${p.x},${p.y})`} tabIndex={0} role="button" aria-label={`${shortLabel(n.label)} (${n.type})`} onClick={() => setSel(n.key)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setSel(n.key))} style={{ cursor: "pointer", outline: "none" }}>
                        {n.type === "record" ? <rect x={-9} y={-9} width={18} height={18} rx={4} fill={COLORS[n.type]} stroke={on ? "var(--text)" : "var(--bg)"} strokeWidth={on ? 3 : 2} /> : <circle r={n.type === "event" ? 16 : 11} fill={COLORS[n.type] ?? "var(--text-3)"} stroke={on ? "var(--text)" : "var(--bg)"} strokeWidth={on ? 3 : 2} />}
                        <text y={n.type === "event" ? 32 : 26} textAnchor="middle">{shortLabel(n.label)}</text>
                        {n.label.length > 34 && <title>{n.label}</title>}
                      </g>
                    );
                  })}
                </svg>
                <div style={{ position: "absolute", right: 10, top: 10, display: "grid", gap: 6 }}>
                  <button className="btn icon" aria-label="Zoom in" onClick={() => zoom(0.8)}><Plus size={16} /></button>
                  <button className="btn icon" aria-label="Zoom out" onClick={() => zoom(1.25)}><Minus size={16} /></button>
                  <button className="btn icon" aria-label="Fit" onClick={() => setVb(fit)}><Maximize size={16} /></button>
                </div>
                <div className="legend float" style={{ position: "absolute", left: 10, bottom: 10, padding: 8 }}>
                  {Object.entries(COLORS).map(([k, c]) => <span key={k}><i style={{ background: c, borderRadius: k === "record" ? 3 : "50%" }} />{k}</span>)}
                  <span className="meta">Dashed = suggested, not reviewed</span>
                </div>
              </div>
              <aside className="card stack" aria-label="Selected node" style={{ position: "sticky", top: 12 }}>
                {!selNode && <p className="meta">Select a node to see its links and the evidence behind each.</p>}
                {selNode && (
                  <>
                    <div className="row"><span className="badge">{selNode.type}</span><span className="spacer" /><button className="btn sm ghost" onClick={() => { setHidden((h) => new Set(h).add(selNode.key)); setSel(null); }}>Hide</button></div>
                    <h2 style={{ margin: 0, fontSize: 16 }}>{selNode.label}</h2>
                    {selNode.detail && <p className="meta" style={{ margin: 0 }}>{selNode.detail}</p>}
                    {selNode.type === "event" && <Link className="btn sm" href={`/events/${selNode.id}`} onClick={() => setSelection(selNode.id)}>Open event</Link>}
                    {selNode.type === "record" && <Link className="btn sm" href={`/records/${selNode.id}`}>Open record</Link>}
                    <h3>Links ({selEdges.length})</h3>
                    {selEdges.map((e) => (
                      <div key={e.id} className="claim">
                        <div><strong>{e.rel}</strong> → {label(e.from === sel ? e.to : e.from)}</div>
                        <div className="meta">{e.rationale}</div>
                        <div className="meta">{e.reviewed ? "Reviewed" : "Suggested"} · {e.method}{e.evidence_record_id && <> · evidence: <Link href={`/records/${e.evidence_record_id}`}>{e.evidence_title ?? "record"}</Link></>}</div>
                      </div>
                    ))}
                  </>
                )}
              </aside>
            </div>
          ) : (
            <div className="card" style={{ padding: 0, overflowX: "auto" }}>
              <table className="table">
                <thead><tr><th>From</th><th>Relationship</th><th>To</th><th>Evidence</th><th>Status</th></tr></thead>
                <tbody>{edges.map((e) => <tr key={e.id}><td>{label(e.from)}</td><td>{e.rel}</td><td>{label(e.to)}</td><td>{e.evidence_record_id ? <Link href={`/records/${e.evidence_record_id}`}>{e.evidence_title ?? "record"}</Link> : "—"}<div className="meta">{e.rationale}</div></td><td>{e.reviewed ? "Reviewed" : "Suggested"}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function shortLabel(l: string) {
  return l.length > 34 ? l.slice(0, 32) + "…" : l;
}
