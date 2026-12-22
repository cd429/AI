"use client";
/* eslint-disable react-hooks/refs -- menu/inspector action closures read layout refs only when a user invokes them (event time), never during render. */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Maximize2, Minus, Pin, PinOff, Plus, StickyNote, EyeOff, Columns2, List, LayoutGrid, Map as MapIcon } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { api } from "@/components/api";
import { useApi } from "@/components/hooks";
import { fmtTime, STATE_LABEL } from "@/components/format";
import { ContextMenu, type MenuItem } from "@/components/ContextMenu";
import { ErrorNote, Spinner, StateBadge, TrainingBadge, TypeBadge } from "@/components/ui";
import { safeHref } from "@/components/Evidence";
import { bounds, CARD_H, CARD_W, layoutBoard, type BoardLayout } from "@/modules/boards/layout";

type Rec = { id: string; source_id: string; title: string; publisher: string; source_type: string; published_at: string | null; occurred_start: string | null; occurred_precision: string; evidence_state: string; record_status: string; canonical_url: string | null; excerpt: string | null; location_label: string | null; location_type: string; synthetic: boolean; current_version: number; syndication_group: string | null };
type Evt = { id: string; title: string; state: string; event_type: string; occurred_start: string | null; occurred_precision: string; location_label: string | null; synthetic: boolean };
type Node = { id: string; kind: "question" | "record" | "event" | "source-group" | "note"; ref_id: string | null; label: string; body: string | null; x: number; y: number; pinned: boolean; hidden: boolean; group: string | null; time: string | null; record?: Rec | null; event?: Evt | null };
type Edge = { id: string; from_node: string; to_node: string; rel: string; support_record_id: string | null; support_title: string | null; rationale: string; method: string; reviewed: boolean; hidden: boolean };
type BoardData = { board: { id: string; title: string; question: string | null; run_id: string | null; layout: BoardLayout; updated_at: string }; nodes: Node[]; edges: Edge[]; mode: string };

const REL_LABEL: Record<string, string> = {
  answers: "answers",
  "from-source": "published by",
  "describes-event": "describes event",
  "disputes-event": "disputes event",
  corrects: "corrects",
  "duplicate-of": "copy of",
  supports: "supports",
  contradicts: "contradicts",
  cites: "cites",
  related: "returned results for",
  "note-on": "note on",
};
const KIND_LABEL: Record<Node["kind"], string> = { question: "Question", record: "Source record", event: "Event", "source-group": "Source family", note: "Your note" };

export function BoardView({ id }: { id: string }) {
  const { tz, toast, caps } = useApp();
  const { data, error, loading, reload } = useApi<BoardData>(`/api/boards/${id}`, [id]);
  const [nodes, setNodes] = useState<Node[]>([]);
  const [view, setView] = useState({ x: 0, y: 0, k: 0.7 });
  const [sel, setSel] = useState<{ type: "node" | "edge"; id: string } | null>(null);
  const [mode, setMode] = useState<"wall" | "list">("wall");
  const [present, setPresent] = useState(false);
  const [compare, setCompare] = useState<string[]>([]);
  const [menu, setMenu] = useState<{ x: number; y: number; node: Node } | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [layout, setLayout] = useState<BoardLayout>("radial");
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ kind: "pan" | "node"; id?: string; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const dirty = useRef<Map<string, { id: string; x: number; y: number; pinned?: boolean; hidden?: boolean }>>(new Map());
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const history = useRef<{ id: string; x: number; y: number; pinned: boolean }[][]>([]);
  const [canUndo, setCanUndo] = useState(false);

  useEffect(() => {
    if (data) {
      setNodes(data.nodes);
      setLayout(data.board.layout);
    }
  }, [data]);

  const visible = useMemo(() => nodes.filter((n) => !n.hidden), [nodes]);
  const byId = useMemo(() => new Map(visible.map((n) => [n.id, n])), [visible]);
  const edges = useMemo(() => (data?.edges ?? []).filter((e) => !e.hidden && byId.has(e.from_node) && byId.has(e.to_node)), [data, byId]);
  const [hl, setHl] = useState<{ label: string; ids: Set<string> } | null>(null);
  const [cmd, setCmd] = useState("");
  const [cmdNote, setCmdNote] = useState<string | null>(null);
  const neighbours = useMemo(() => {
    if (!sel) return hl?.ids ?? null;
    const s = new Set<string>();
    if (sel.type === "node") {
      s.add(sel.id);
      for (const e of edges) {
        if (e.from_node === sel.id || e.to_node === sel.id) {
          s.add(e.from_node);
          s.add(e.to_node);
        }
      }
    } else {
      const e = edges.find((x) => x.id === sel.id);
      if (e) {
        s.add(e.from_node);
        s.add(e.to_node);
      }
    }
    return s;
  }, [sel, hl, edges]);

  const fit = useCallback(
    (only?: Node[]) => {
      const el = stage.current;
      if (!el) return;
      const b = bounds(only ?? visible);
      const w = el.clientWidth;
      const h = el.clientHeight;
      const k = Math.max(0.2, Math.min(1.25, Math.min((w - 80) / (b.maxX - b.minX), (h - 80) / (b.maxY - b.minY))));
      setView({ k, x: w / 2 - ((b.minX + b.maxX) / 2) * k, y: h / 2 - ((b.minY + b.maxY) / 2) * k });
    },
    [visible],
  );
  const readableView = useCallback(() => {
    const el = stage.current;
    if (!el || !visible.length) return;
    {
      // Open at a readable scale: fit everything if that keeps cards legible, otherwise center on the question.
      const b = bounds(visible);
      const k = Math.min((el.clientWidth - 80) / (b.maxX - b.minX), (el.clientHeight - 80) / (b.maxY - b.minY));
      if (k >= 0.6) fit();
      else {
        const q = visible.find((n) => n.kind === "question") ?? visible[0]!;
        const kk = 0.72;
        setView({ k: kk, x: el.clientWidth / 2 - (q.x + CARD_W / 2) * kk, y: el.clientHeight / 2 - (q.y + CARD_H / 2) * kk });
      }
    }
  }, [visible, fit]);
  const fitted = useRef(false);
  useEffect(() => {
    if (!fitted.current && visible.length && stage.current) {
      fitted.current = true;
      readableView();
    }
  }, [visible, readableView]);

  const flush = useCallback(() => {
    if (!dirty.current.size) return;
    const batch = [...dirty.current.values()];
    dirty.current.clear();
    api(`/api/boards/${id}`, { method: "PATCH", body: { nodes: batch } }).catch((e) => toast(`Layout not saved: ${(e as Error).message}`, "error"));
  }, [id, toast]);
  const queue = useCallback(
    (ch: { id: string; x: number; y: number; pinned?: boolean; hidden?: boolean }[]) => {
      for (const c of ch) dirty.current.set(c.id, { ...dirty.current.get(c.id), ...c });
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(flush, 600);
    },
    [flush],
  );
  useEffect(() => () => flush(), [flush]);

  const snapshot = () => {
    history.current.push(nodes.map((n) => ({ id: n.id, x: n.x, y: n.y, pinned: n.pinned })));
    if (history.current.length > 30) history.current.shift();
    setCanUndo(true);
  };
  const undo = () => {
    const prev = history.current.pop();
    setCanUndo(history.current.length > 0);
    if (!prev) return;
    const m = new Map(prev.map((p) => [p.id, p]));
    setNodes((ns) => ns.map((n) => (m.has(n.id) ? { ...n, ...m.get(n.id)! } : n)));
    queue(prev.map((p) => ({ id: p.id, x: p.x, y: p.y, pinned: p.pinned })));
  };

  const applyLayout = (p: BoardLayout) => {
    snapshot();
    const placed = layoutBoard(nodes, p);
    setNodes(placed);
    setLayout(p);
    queue(placed.map((n) => ({ id: n.id, x: n.x, y: n.y })));
    api(`/api/boards/${id}`, { method: "PATCH", body: { layout: p } }).catch(() => {});
    requestAnimationFrame(() => fit(placed.filter((n) => !n.hidden)));
  };

  const onPointerDown = (e: React.PointerEvent, node?: Node) => {
    if (e.button !== 0) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = node ? { kind: "node", id: node.id, sx: e.clientX, sy: e.clientY, ox: node.x, oy: node.y, moved: false } : { kind: "pan", sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y, moved: false };
    if (node) e.stopPropagation();
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    if (!d.moved && d.kind === "node") snapshot();
    d.moved = true;
    if (d.kind === "pan") setView((v) => ({ ...v, x: d.ox + dx, y: d.oy + dy }));
    else setNodes((ns) => ns.map((n) => (n.id === d.id ? { ...n, x: d.ox + dx / view.k, y: d.oy + dy / view.k, pinned: true } : n)));
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === "node" && d.moved) {
      const n = nodes.find((x) => x.id === d.id);
      if (n) queue([{ id: n.id, x: n.x, y: n.y, pinned: true }]);
    } else if (d.kind === "node" && d.id) {
      setSel({ type: "node", id: d.id });
    } else if (d.kind === "pan" && !d.moved) {
      setSel(null);
    }
  };
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      setView((v) => {
        const k = Math.max(0.15, Math.min(2.2, v.k * Math.exp(-e.deltaY * 0.0015)));
        return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [mode]);
  const zoom = (f: number) => {
    const el = stage.current;
    if (!el) return;
    const px = el.clientWidth / 2;
    const py = el.clientHeight / 2;
    setView((v) => {
      const k = Math.max(0.15, Math.min(2.2, v.k * f));
      return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k };
    });
  };

  const selectedNode = sel?.type === "node" ? byId.get(sel.id) : undefined;
  const selectedEdge = sel?.type === "edge" ? edges.find((e) => e.id === sel.id) : undefined;

  const setPinned = (n: Node, pinned: boolean) => {
    setNodes((ns) => ns.map((x) => (x.id === n.id ? { ...x, pinned } : x)));
    queue([{ id: n.id, x: n.x, y: n.y, pinned }]);
  };
  const hide = (n: Node) => {
    snapshot();
    setNodes((ns) => ns.map((x) => (x.id === n.id ? { ...x, hidden: true } : x)));
    queue([{ id: n.id, x: n.x, y: n.y, hidden: true }]);
    setSel(null);
    toast("Removed from this board's view (the record itself is unchanged).");
  };
  const toggleCompare = (n: Node) => setCompare((c) => (c.includes(n.id) ? c.filter((x) => x !== n.id) : [...c, n.id].slice(-2)));
  const focusNode = (n: Node) => {
    setSel({ type: "node", id: n.id });
    const el = stage.current;
    if (el) setView((v) => ({ ...v, x: el.clientWidth / 2 - (n.x + CARD_W / 2) * v.k, y: el.clientHeight / 2 - (n.y + CARD_H / 2) * v.k }));
  };

  const menuItems = (n: Node): MenuItem[] => {
    const href = n.record ? safeHref(n.record.canonical_url) : null;
    return [
      { label: "Inspect", run: () => setSel({ type: "node", id: n.id }) },
      { label: "Open original", ...(href ? { run: () => window.open(href, "_blank", "noopener,noreferrer") } : { disabled: n.record ? "This source gives no link" : "Not a source record" }) },
      { label: compare.includes(n.id) ? "Remove from compare" : "Add to compare", ...(n.kind === "record" ? { run: () => toggleCompare(n) } : { disabled: "Only source records can be compared" }) },
      { label: n.pinned ? "Unpin" : "Pin in place", run: () => setPinned(n, !n.pinned) },
      { label: "Center on this", run: () => focusNode(n) },
      { label: "Add a note about this", run: () => { setSel({ type: "node", id: n.id }); setNoteOpen(true); } },
      { label: "Remove from view", ...(n.kind === "question" ? { disabled: "The question anchors the board" } : { run: () => hide(n) }) },
    ];
  };

  const params = useSearchParams();
  const layoutParam = params.get("layout");
  const appliedParam = useRef(false);
  useEffect(() => {
    if (appliedParam.current || !nodes.length || !layoutParam || !["radial", "source", "chronology"].includes(layoutParam)) return;
    appliedParam.current = true;
    if (layoutParam !== layout) applyLayout(layoutParam as BoardLayout);
    // one-shot when the board first loads with ?layout=
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes.length, layoutParam]);

  /** Board commands (deterministic, allowlisted). The assistant rearranges and filters the wall; it never edits sources. */
  const runCommand = (raw: string) => {
    const t = raw.trim().toLowerCase();
    if (!t) return;
    const say = (x: string) => setCmdNote(x);
    if (/\b(by source|source famil|group by source)/.test(t)) { applyLayout("source"); return say("Arranged by source family."); }
    if (/\b(chronolog|by time|timeline order|in order)/.test(t)) { applyLayout("chronology"); return say("Arranged chronologically."); }
    if (/\b(around the question|radial|reset layout)/.test(t)) { applyLayout("radial"); return say("Arranged around the question."); }
    if (/^(fit|fit all|show all|zoom out)/.test(t)) { setHl(null); fit(); return say("Fitted the whole board."); }
    if (/\bpresent|full ?screen|wall mode/.test(t)) { setPresent(true); return say("Present mode. Press Escape to return."); }
    if (/\blist\b/.test(t)) { setMode("list"); return say("Showing the board as a list."); }
    if (/\b(wall|canvas|graph view)\b/.test(t)) { setMode("wall"); return say("Showing the wall."); }
    if (/\b(clear|reset) (highlight|filter)|^show everything/.test(t)) { setHl(null); return say("Highlight cleared."); }
    const pick = (label: string, f: (n: Node) => boolean) => {
      const ids = new Set(visible.filter(f).map((n) => n.id));
      if (!ids.size) { setHl(null); return say(`Nothing on this board is ${label}.`); }
      setSel(null);
      setHl({ label, ids });
      fit(visible.filter((n) => ids.has(n.id)));
      say(`Highlighted ${ids.size} card(s) ${label}. Say “clear highlight” to undo.`);
    };
    if (/unverified|unconfirmed|disputed|not (yet )?(verified|confirmed)/.test(t)) return pick("that are unverified, disputed or corrected", (n) => /unverified|disputed|corrected|superseded|retracted/.test(`${n.record?.evidence_state ?? ""} ${n.record?.record_status ?? ""} ${n.event?.state ?? ""}`));
    if (/\bofficial\b/.test(t)) return pick("from official sources", (n) => n.record?.source_type === "official");
    if (/\bevents?\b/.test(t) && /\b(show|only|highlight|focus)\b/.test(t)) return pick("that are events", (n) => n.kind === "event");
    const f = t.match(/^(focus( on)?|find|highlight|show)\s+(.+)$/);
    if (f) { const w = f[3]!.replace(/^(the|cards? about|about)\s+/, ""); return pick(`mentioning “${w}”`, (n) => n.label.toLowerCase().includes(w)); }
    say("Board commands: arrange by source / chronologically / around the question · fit · present · list · wall · show unverified · show official · focus <word> · clear highlight.");
  };

  useEffect(() => {
    document.documentElement.toggleAttribute("data-present", present);
    if (present) requestAnimationFrame(() => readableView());
    return () => document.documentElement.removeAttribute("data-present");
    // fit is stable enough for this one-shot; re-fitting on every fit identity change would fight the user's pan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [present]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.key === "Escape") { if (present) setPresent(false); else if (sel) setSel(null); else setHl(null); }
      if (e.key === "f" && !e.metaKey && !e.ctrlKey) fit();
      if (e.key === "p" && !e.metaKey && !e.ctrlKey) setPresent((v) => !v);
      if ((e.key === "z" || e.key === "Z") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        undo();
      }
      if (e.key === "+" || e.key === "=") zoom(1.2);
      if (e.key === "-") zoom(1 / 1.2);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (loading && !data) return <div className="page"><Spinner label="Loading board" /></div>;
  if (error) return <div className="page"><ErrorNote error={error} onRetry={reload} /></div>;
  if (!data) return null;
  const synthetic = caps?.synthetic;
  const recCount = visible.filter((n) => n.kind === "record").length;
  const evCount = visible.filter((n) => n.kind === "event").length;
  const famCount = visible.filter((n) => n.kind === "source-group").length;
  const cmp = compare.map((cid) => byId.get(cid)).filter((n): n is Node => !!n?.record);

  return (
    <div className={`board-shell${present ? " present" : ""}`}>
      {present && (
        <div className="present-bar">
          <span className="present-title">{data.board.question ?? data.board.title}</span>
          <span className={`badge ${synthetic ? "training" : ""}`}>{synthetic ? "Fictional training data" : `Public sources · ${recCount} records · ${famCount} source families`}</span>
          <span className="spacer" />
          <button className="btn sm" onClick={() => setPresent(false)}>Exit present (Esc)</button>
        </div>
      )}
      <header className="board-head">
        <div className="board-q">
          <div className="meta">Investigation board{synthetic ? " · training (fictional)" : ""}</div>
          <h1 title={data.board.question ?? data.board.title}>{data.board.question ?? data.board.title}</h1>
          <div className="meta" role="status">{recCount} source records · {famCount} source families · {evCount} events · {edges.length} links{data.board.run_id ? " · from a saved search snapshot" : ""}</div>
        </div>
        {synthetic && <TrainingBadge />}
        <div className="board-tools" role="toolbar" aria-label="Board tools">
          <div className="seg" role="group" aria-label="Arrange">
            {(["radial", "source", "chronology"] as const).map((p) => (
              <button key={p} className="btn sm" aria-pressed={layout === p} onClick={() => applyLayout(p)}>{p === "radial" ? "Around question" : p === "source" ? "By source" : "Chronology"}</button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="View">
            <button className="btn sm" aria-pressed={mode === "wall"} onClick={() => setMode("wall")}><LayoutGrid size={14} aria-hidden /> Wall</button>
            <button className="btn sm" aria-pressed={mode === "list"} onClick={() => setMode("list")}><List size={14} aria-hidden /> List</button>
          </div>
          <button className="btn sm" onClick={() => setNoteOpen(true)}><StickyNote size={14} aria-hidden /> Note</button>
          <button className="btn sm" disabled={cmp.length < 2} onClick={() => setSel(null)} aria-describedby="cmp-hint"><Columns2 size={14} aria-hidden /> Compare {cmp.length}/2</button>
          <span id="cmp-hint" className="sr-only">Pick two source records with Add to compare.</span>
          <button className="btn sm" onClick={undo} disabled={!canUndo} title="Undo layout change (Ctrl+Z)">Undo</button>
          <button className="btn sm" onClick={() => setPresent(true)} title="Present on a wall display (P)">Present</button>
        </div>
        <form className="board-cmd" onSubmit={(e) => { e.preventDefault(); runCommand(cmd); setCmd(""); }}>
          <label htmlFor="board-cmd" className="sr-only">Tell the board what to do</label>
          <input id="board-cmd" className="input" value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="Tell the board: arrange by source · show unverified · focus seawall · present" maxLength={200} autoComplete="off" />
          {cmdNote && <span className="meta" role="status">{cmdNote}</span>}
        </form>
      </header>
      <div className="board-body">
        {mode === "wall" ? (
          <div
            ref={stage}
            className="board-stage"
            onPointerDown={(e) => onPointerDown(e)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="Evidence wall. Drag the background to pan, scroll to zoom, drag cards to arrange. A list view is available."
            role="application"
          >
            <div className="board-plane" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
              <svg className="board-edges" aria-hidden width="1" height="1" style={{ overflow: "visible" }}>
                {edges.map((e) => {
                  const a = byId.get(e.from_node)!;
                  const b = byId.get(e.to_node)!;
                  const on = neighbours?.has(a.id) && neighbours?.has(b.id);
                  const dim = neighbours && !on;
                  const isSel = sel?.type === "edge" && sel.id === e.id;
                  const x1 = a.x + CARD_W / 2, y1 = a.y + CARD_H / 2, x2 = b.x + CARD_W / 2, y2 = b.y + CARD_H / 2;
                  return (
                    <g key={e.id} className={`edge rel-${e.rel}${dim ? " dim" : ""}${on || isSel ? " on" : ""}`}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} strokeDasharray={e.reviewed || e.method === "deterministic" ? undefined : "6 5"} />
                      <line className="hit" x1={x1} y1={y1} x2={x2} y2={y2} onPointerDown={(ev) => { ev.stopPropagation(); setSel({ type: "edge", id: e.id }); }} />
                      {(on || isSel) && view.k > 0.45 && <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 6} textAnchor="middle">{REL_LABEL[e.rel] ?? e.rel}</text>}
                    </g>
                  );
                })}
              </svg>
              {visible.map((n) => {
                const dim = neighbours && !neighbours.has(n.id);
                const isSel = sel?.type === "node" && sel.id === n.id;
                const st = n.record?.record_status === "retracted" ? "retracted" : n.record?.record_status === "superseded" ? "superseded" : n.record?.evidence_state ?? n.event?.state ?? "";
                return (
                  <button
                    key={n.id}
                    className={`bcard k-${n.kind}${isSel ? " sel" : ""}${dim ? " dim" : ""}${compare.includes(n.id) ? " cmp" : ""} st-${st}`}
                    style={{ left: n.x, top: n.y, width: CARD_W, minHeight: n.kind === "question" ? CARD_H : undefined }}
                    onPointerDown={(e) => onPointerDown(e, n)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); focusNode(n); } if (e.key === "F10" && e.shiftKey) { e.preventDefault(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ x: r.left + 20, y: r.top + 20, node: n }); } }}
                    onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setMenu({ x: e.clientX, y: e.clientY, node: n }); }}
                    aria-pressed={isSel}
                    aria-label={`${KIND_LABEL[n.kind]}: ${n.label}`}
                  >
                    <span className="bk">{KIND_LABEL[n.kind]}{n.pinned && n.kind !== "note" ? " · pinned" : ""}</span>
                    <span className="bt">{n.label}</span>
                    {n.record && (
                      <span className="bm">
                        {n.record.publisher} · {n.record.published_at ? fmtTime(n.record.published_at, tz).replace(/,? \d{4}/, "") : "date unknown"}
                        {st && <> · <em>{STATE_LABEL[st] ?? st}</em></>}
                      </span>
                    )}
                    {n.event && <span className="bm">{n.event.location_label ?? "unlocated"} · {STATE_LABEL[n.event.state] ?? n.event.state}</span>}
                    {n.kind === "note" && n.body && <span className="bm">{n.body.slice(0, 120)}</span>}
                  </button>
                );
              })}
            </div>
            <div className="board-zoom float" role="group" aria-label="Zoom">
              <button className="btn sm" onClick={() => zoom(1.2)} aria-label="Zoom in"><Plus size={14} /></button>
              <button className="btn sm" onClick={() => zoom(1 / 1.2)} aria-label="Zoom out"><Minus size={14} /></button>
              <button className="btn sm" onClick={() => fit()} aria-label="Fit all (F)"><Maximize2 size={14} /></button>
            </div>
            <div className="board-legend float meta" aria-hidden>
              <span><i className="lg solid" /> sourced link</span>
              <span><i className="lg dash" /> not yet reviewed</span>
              <span>Right-click a card for actions</span>
            </div>
          </div>
        ) : (
          <div className="board-list" aria-label="Board as a list">
            {(["question", "event", "source-group", "record", "note"] as const).map((k) => {
              const items = visible.filter((n) => n.kind === k);
              if (!items.length) return null;
              return (
                <section key={k}>
                  <h2 className="meta" style={{ margin: "12px 12px 4px" }}>{KIND_LABEL[k]}s ({items.length})</h2>
                  <ul className="list">
                    {items.map((n) => (
                      <li key={n.id}>
                        <button className={`item${sel?.id === n.id ? " selected" : ""}`} onClick={() => setSel({ type: "node", id: n.id })} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, node: n }); }}>
                          <span className="item-title">{n.label}</span>
                          {n.record && <span className="meta">{n.record.publisher} · {fmtTime(n.record.published_at, tz)}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
        <aside className="board-inspector" aria-label="Inspector">
          {cmp.length === 2 && !sel ? (
            <Compare a={cmp[0]!} b={cmp[1]!} tz={tz} onClear={() => setCompare([])} />
          ) : selectedNode ? (
            <NodeInspector n={selectedNode} tz={tz} edges={edges.filter((e) => e.from_node === selectedNode.id || e.to_node === selectedNode.id)} byId={byId} onEdge={(eid) => setSel({ type: "edge", id: eid })} onFocus={focusNode} actions={menuItems(selectedNode)} />
          ) : selectedEdge ? (
            <EdgeInspector e={selectedEdge} byId={byId} boardId={id} onChanged={reload} onFocus={focusNode} />
          ) : (
            <div className="stack" style={{ padding: 16 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>How to read this board</h2>
              <p className="meta" style={{ margin: 0 }}>Every card is a source record, an event grouped from records, a source family, or your own note. Every link names what supports it. A dashed link has not been reviewed yet and proves nothing on its own.</p>
              <ul className="meta" style={{ margin: 0, paddingLeft: 18 }}>
                <li>Select a card to see its source, times and links.</li>
                <li>Add two records to compare them side by side.</li>
                <li>Arrange around the question, by source, or as a chronology. Pinned cards stay put.</li>
              </ul>
              <div className="row" style={{ flexWrap: "wrap" }}>
                <Link className="btn sm" href="/search">New search</Link>
                <Link className="btn sm" href="/dashboard"><MapIcon size={14} aria-hidden /> Map</Link>
                <Link className="btn sm" href="/reports">Draft a report</Link>
              </div>
              <p className="meta" style={{ margin: 0 }}>Keys: F fit · +/− zoom · Ctrl+Z undo · Shift+F10 card menu · Esc clear.</p>
            </div>
          )}
        </aside>
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} title={menu.node.label.slice(0, 60)} items={menuItems(menu.node)} onClose={() => setMenu(null)} />}
      {noteOpen && (
        <NoteDialog
          attachTo={selectedNode ?? null}
          onClose={() => setNoteOpen(false)}
          onSave={async (label, body) => {
            const at = selectedNode ? { x: selectedNode.x + 40, y: selectedNode.y - CARD_H - 40 } : { x: -CARD_W / 2, y: -CARD_H * 3 };
            await api(`/api/boards/${id}/notes`, { body: { label, body, ...at, attachTo: selectedNode?.id ?? null } });
            setNoteOpen(false);
            reload();
          }}
        />
      )}
    </div>
  );
}

function NodeInspector({ n, tz, edges, byId, onEdge, onFocus, actions }: { n: Node; tz: string; edges: Edge[]; byId: Map<string, Node>; onEdge: (id: string) => void; onFocus: (n: Node) => void; actions: MenuItem[] }) {
  const r = n.record;
  const ev = n.event;
  const href = r ? safeHref(r.canonical_url) : null;
  return (
    <div className="stack" style={{ padding: 16, gap: 10 }}>
      <div className="meta">{KIND_LABEL[n.kind]}{r?.synthetic || ev?.synthetic ? " · fictional training data" : ""}</div>
      <h2 style={{ margin: 0, fontSize: 18, lineHeight: 1.3 }}>{n.label}</h2>
      {r && (
        <>
          <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
            <TypeBadge type={r.source_type} />
            <StateBadge state={r.record_status === "retracted" ? "retracted" : r.evidence_state} />
            {r.record_status === "superseded" && <span className="badge warn">superseded by a later version</span>}
          </div>
          <dl className="kv">
            <dt>Publisher</dt><dd>{r.publisher}</dd>
            <dt>Published</dt><dd>{fmtTime(r.published_at, tz)}</dd>
            <dt>Occurred</dt><dd>{r.occurred_start ? fmtTime(r.occurred_start, tz, r.occurred_precision) : r.occurred_precision === "published-only" ? "Not stated (publication time only)" : "Unknown"}</dd>
            <dt>Where</dt><dd>{r.location_label ?? (r.location_type === "unlocated" ? "Unlocated" : r.location_type)}</dd>
            <dt>Version</dt><dd>v{r.current_version}</dd>
          </dl>
          {r.excerpt ? <blockquote className="ev-ex" style={{ margin: 0 }}>{r.excerpt}</blockquote> : <p className="meta" style={{ margin: 0 }}>Headline and link only: this source&apos;s rights don&apos;t allow storing an excerpt.</p>}
          {href && <a className="btn sm" href={href} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden /> Open original</a>}
        </>
      )}
      {ev && (
        <dl className="kv">
          <dt>State</dt><dd>{STATE_LABEL[ev.state] ?? ev.state}</dd>
          <dt>When</dt><dd>{fmtTime(ev.occurred_start, tz, ev.occurred_precision)}</dd>
          <dt>Where</dt><dd>{ev.location_label ?? "Unlocated"}</dd>
          <dt>Details</dt><dd><Link href={`/events/${ev.id}`}>Open event</Link></dd>
        </dl>
      )}
      {n.kind === "note" && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{n.body}</p>}
      <div>
        <h3 className="meta" style={{ margin: "6px 0" }}>Links ({edges.length})</h3>
        <ul className="list">
          {edges.map((e) => {
            const other = byId.get(e.from_node === n.id ? e.to_node : e.from_node)!;
            const dir = e.from_node === n.id ? REL_LABEL[e.rel] ?? e.rel : `← ${REL_LABEL[e.rel] ?? e.rel}`;
            return (
              <li key={e.id}>
                <button className="item" onClick={() => onEdge(e.id)} onDoubleClick={() => onFocus(other)}>
                  <span className="meta">{dir}{e.reviewed || e.method === "deterministic" ? "" : " · not reviewed"}</span>
                  <span>{other.label.slice(0, 110)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
        {actions.filter((a) => a.label !== "Inspect").map((a) => (
          <button key={a.label} className="btn sm" disabled={!!a.disabled} title={a.disabled} onClick={a.run}>
            {a.label === "Pin in place" ? <Pin size={13} aria-hidden /> : a.label === "Unpin" ? <PinOff size={13} aria-hidden /> : a.label === "Remove from view" ? <EyeOff size={13} aria-hidden /> : null} {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function EdgeInspector({ e, byId, boardId, onChanged, onFocus }: { e: Edge; byId: Map<string, Node>; boardId: string; onChanged: () => void; onFocus: (n: Node) => void }) {
  const { toast } = useApp();
  const a = byId.get(e.from_node)!;
  const b = byId.get(e.to_node)!;
  const set = async (p: { reviewed?: boolean; hidden?: boolean }) => {
    try {
      await api(`/api/boards/${boardId}/edges/${e.id}`, { method: "PATCH", body: p });
      onChanged();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };
  return (
    <div className="stack" style={{ padding: 16, gap: 10 }}>
      <div className="meta">Link</div>
      <h2 style={{ margin: 0, fontSize: 16, lineHeight: 1.35 }}>
        <button className="linkish" onClick={() => onFocus(a)}>{a.label.slice(0, 80)}</button> <em className="meta">{REL_LABEL[e.rel] ?? e.rel}</em> <button className="linkish" onClick={() => onFocus(b)}>{b.label.slice(0, 80)}</button>
      </h2>
      <dl className="kv">
        <dt>Why</dt><dd>{e.rationale}</dd>
        <dt>Supported by</dt><dd>{e.support_title ?? (e.method === "analyst" ? "Your note (not a source)" : "Search snapshot membership")}</dd>
        <dt>Method</dt><dd>{e.method === "fixture" ? "Training fixture" : e.method === "deterministic" ? "Rule-based (from source metadata)" : "Analyst"}</dd>
        <dt>Review</dt><dd>{e.reviewed ? "Reviewed" : "Not reviewed: treat as a lead, not proof"}</dd>
      </dl>
      <div className="row" style={{ gap: 6 }}>
        <button className="btn sm" onClick={() => set({ reviewed: !e.reviewed })}>{e.reviewed ? "Mark not reviewed" : "Mark reviewed"}</button>
        <button className="btn sm" onClick={() => set({ hidden: true })}>Hide link</button>
      </div>
    </div>
  );
}

function Compare({ a, b, tz, onClear }: { a: Node; b: Node; tz: string; onClear: () => void }) {
  const rows: [string, (r: Rec) => string][] = [
    ["Publisher", (r) => r.publisher],
    ["Source type", (r) => r.source_type],
    ["Published", (r) => fmtTime(r.published_at, tz)],
    ["Occurred", (r) => (r.occurred_start ? fmtTime(r.occurred_start, tz, r.occurred_precision) : "Not stated")],
    ["Where", (r) => r.location_label ?? "Unlocated"],
    ["Evidence state", (r) => STATE_LABEL[r.evidence_state] ?? r.evidence_state],
    ["Record status", (r) => r.record_status],
    ["Copy group", (r) => (r.syndication_group ? "Shares a syndication group" : "Independent")],
  ];
  const same = a.record!.syndication_group && a.record!.syndication_group === b.record!.syndication_group;
  return (
    <div className="stack" style={{ padding: 16, gap: 10 }}>
      <div className="row"><h2 style={{ margin: 0, fontSize: 16 }}>Compare two records</h2><span className="spacer" /><button className="btn sm ghost" onClick={onClear}>Clear</button></div>
      {same && <div className="notice">These two are copies of the same story. They count as one source, not independent confirmation.</div>}
      <table className="table cmp-table">
        <thead><tr><th scope="col"></th><th scope="col">{a.label.slice(0, 60)}</th><th scope="col">{b.label.slice(0, 60)}</th></tr></thead>
        <tbody>
          {rows.map(([k, f]) => {
            const va = f(a.record!);
            const vb = f(b.record!);
            return <tr key={k} className={va !== vb ? "diff" : ""}><th scope="row">{k}</th><td>{va}</td><td>{vb}</td></tr>;
          })}
          <tr><th scope="row">Excerpt</th><td>{a.record!.excerpt ?? "Link only"}</td><td>{b.record!.excerpt ?? "Link only"}</td></tr>
        </tbody>
      </table>
      <p className="meta" style={{ margin: 0 }}>Highlighted rows differ. Differences in wording are not resolved automatically; open both originals to judge.</p>
    </div>
  );
}

function NoteDialog({ attachTo, onClose, onSave }: { attachTo: Node | null; onClose: () => void; onSave: (label: string, body: string) => Promise<void> }) {
  const [label, setLabel] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="note-h" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form
        className="dialog"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await onSave(label.trim(), body.trim());
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dialog-head"><h2 id="note-h" style={{ margin: 0, fontSize: 16 }}>Add a note{attachTo ? " about this card" : ""}</h2></div>
        <div className="dialog-body stack">
          {attachTo && <p className="meta" style={{ margin: 0 }}>Linked to: {attachTo.label.slice(0, 100)}</p>}
          <label className="stack" style={{ gap: 4 }}>Title<input className="input" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={200} required autoFocus /></label>
          <label className="stack" style={{ gap: 4 }}>Note (your words; shown as analyst note, never as a source)<textarea className="input" rows={4} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} /></label>
          <div className="row"><span className="spacer" /><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !label.trim()}>Add note</button></div>
        </div>
      </form>
    </div>
  );
}
