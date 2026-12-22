"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Pin, PanelRightClose, ListFilter, Search as SearchIcon, X } from "lucide-react";
import { useApp } from "../AppContext";
import { api } from "../api";
import { useApi } from "../hooks";
import { safeHref } from "../Evidence";
import { STATE_LABEL } from "../format";
import { useSearchMachine, whyText, type Hit } from "../search/machine";
import { coverageKind } from "../search/coverage-status";

/**
 * Query workstation: one query row (type, text, window, scope), honest result codes, a sortable result table and a
 * fielded return-sheet inspector with working actions. Public sources and this workspace only. It is an original
 * design; it does not imitate, connect to, or claim access to any government or law-enforcement system.
 */

export type QueryType = "event" | "news" | "social" | "org" | "reference" | "document" | "key";
const TYPES: { id: QueryType; label: string; mode: string; hint: string }[] = [
  { id: "event", label: "Public event", mode: "all", hint: "Public event keywords, place, time. e.g. coastal flooding last 48 hours" },
  { id: "news", label: "News", mode: "news", hint: "Topic or institution in published news. e.g. transit strike" },
  { id: "social", label: "Social topic", mode: "community", hint: "Public topic or hashtag on connected platforms. e.g. wildfire" },
  { id: "org", label: "Organization", mode: "official", hint: "Public statements and official records about a public institution" },
  { id: "reference", label: "Reference", mode: "reference", hint: "General research question answered from reference sources" },
  { id: "document", label: "Document", mode: "documents", hint: "Your stored documents and notebooks by title or keyword" },
  { id: "key", label: "Record key", mode: "", hint: "Exact record id, source reference number or exact title in this workspace" },
];
const WINDOWS = [
  { id: "24h", label: "Last 24 h", ms: 24 * 3600e3 },
  { id: "48h", label: "Last 48 h", ms: 48 * 3600e3 },
  { id: "7d", label: "Last 7 days", ms: 7 * 86400e3 },
  { id: "30d", label: "Last 30 days", ms: 30 * 86400e3 },
  { id: "any", label: "Any time", ms: 0 },
];
const SCOPES = [
  { id: "all", label: "All eligible sources" },
  { id: "official", label: "Official only" },
  { id: "publisher", label: "Publishers only" },
  { id: "community", label: "Community only" },
];

type Rec = Hit & { first_retrieved_at?: string | null; matched_on?: string; external_id?: string | null; current_version?: number };
type Code = "MATCHES FOUND" | "NO MATCHES IN SEARCHED COVERAGE" | "NO ELIGIBLE SOURCES" | "PARTIAL COVERAGE" | "ERROR" | "CANCELLED" | "NOT PERFORMED" | "NEEDS SCOPE" | "RUNNING" | "EXACT KEY MATCH" | "CANDIDATES" | "AMBIGUOUS";
type SourceRow = { manifest: { id: string; name: string; family: string; category: string; cannot: string; capabilities: { history: string } }; inMode: boolean; state: string };
const CONNECTED = new Set(["Current", "Recent", "Stale", "Degraded", "Awaiting first fetch", "Current (fixture)", "Cached (simulated outage)"]);
const SS_KEY = "nexavryn.query.v1";

function ts(iso: string | null | undefined, tz: string, precision = "exact") {
  if (!iso) return "Not stated";
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  if (["date", "date-only", "day"].includes(precision)) return `${date} (date only)`;
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false, timeZoneName: "short" }).format(d);
  return `${date} ${time}${precision === "approximate" ? " (approx.)" : ""}`;
}

export function QueryWorkstation({ initialType = "event", lockType = false }: { initialType?: QueryType; lockType?: boolean }) {
  const { tz, caps, toast, setSelection } = useApp();
  const router = useRouter();
  const m = useSearchMachine();
  const [type, setType] = useState<QueryType>(initialType);
  const [text, setText] = useState("");
  const [win, setWin] = useState("any");
  const [scope, setScope] = useState("all");
  const [sort, setSort] = useState<"relevance" | "newest" | "official">("relevance");
  const [sel, setSel] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [platform, setPlatform] = useState<string | null>(null);
  const [coverOpen, setCoverOpen] = useState(false);
  const [inspector, setInspector] = useState(true);
  const [lookup, setLookup] = useState<{ ref: string; rows: Rec[]; error?: string; pending?: boolean } | null>(null);
  const [started, setStarted] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [pinMenu, setPinMenu] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const restored = useRef(false);
  const boards = useApi<{ id: string; title: string; records: number }[]>(pinMenu ? "/api/boards" : null, [pinMenu]);
  const sources = useApi<SourceRow[]>(type === "social" ? "/api/sources" : null, [caps?.mode, type]);

  const live = !caps?.synthetic;
  const t = TYPES.find((x) => x.id === type)!;
  const running = m.s.phase === "planning" || m.s.phase === "running";

  // Keep the query, filters and selection across ordinary navigation (session only; source data is not copied here).
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const raw = sessionStorage.getItem(`${SS_KEY}.${caps?.mode ?? "x"}`);
      if (!raw) return;
      const v = JSON.parse(raw) as { type: QueryType; text: string; win: string; scope: string; runId?: string; sel?: string };
      if (!lockType && TYPES.some((x) => x.id === v.type)) setType(v.type);
      setText(v.text ?? "");
      setWin(v.win ?? "any");
      setScope(v.scope ?? "all");
      if (v.runId && (!lockType || v.type === initialType)) {
        void m.open(v.runId);
        if (v.sel) setSel(v.sel);
      }
    } catch {}
  }, [caps?.mode, lockType, initialType, m]);
  useEffect(() => {
    try {
      sessionStorage.setItem(`${SS_KEY}.${caps?.mode ?? "x"}`, JSON.stringify({ type, text, win, scope, runId: m.s.run?.id, sel }));
    } catch {}
  }, [type, text, win, scope, m.s.run?.id, sel, caps?.mode]);
  useEffect(() => {
    if (!running) return;
    const i = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(i);
  }, [running]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target as HTMLElement)?.closest("input,textarea,select")) { e.preventDefault(); inputRef.current?.focus(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const community = useMemo(() => (sources.data ?? []).filter((s) => s.manifest.category === "community" && s.inMode), [sources.data]);
  const connected = community.filter((s) => CONNECTED.has(s.state));

  const run = async () => {
    const q = text.trim();
    if (!q) return;
    setSel(null);
    setPicked(new Set());
    setStarted(Date.now());
    setNow(Date.now());
    if (type === "key") {
      m.reset();
      setLookup({ ref: q, rows: [], pending: true });
      try {
        const r = await api<{ candidates: Rec[] }>(`/api/records/lookup?ref=${encodeURIComponent(q)}`);
        setLookup({ ref: q, rows: r.candidates });
        if (r.candidates[0]) setSel(r.candidates[0].id);
      } catch (e) {
        setLookup({ ref: q, rows: [], error: (e as Error).message });
      }
      return;
    }
    setLookup(null);
    const w = WINDOWS.find((x) => x.id === win)!;
    const scoped = scope === "all" || type === "social" ? q : `${q} type:${scope}`;
    const p = await m.plan(scoped, { mode: t.mode, since: w.ms ? new Date(Date.now() - w.ms).toISOString() : undefined, sort: sort === "newest" ? "newest" : "relevance" });
    if (!p || p.intent === "restricted" || p.clarification) return;
    await m.run(p, sort);
  };

  // Result code from actual run state and coverage, never from animation.
  const allCov = m.s.run?.coverage ?? [];
  // On Social, coverage is counted over community platforms only.
  const cov = type === "social" && community.length ? allCov.filter((c) => community.some((x) => x.manifest.id === c.source_id)) : allCov;
  const checked = cov.filter((c) => coverageKind(c.status) === "checked");
  const failed = cov.filter((c) => coverageKind(c.status) === "failed");
  const notChecked = cov.filter((c) => coverageKind(c.status) === "not-checked");
  const eligible = m.s.sources.filter((x) => x.eligible);
  let hits: Rec[] = lookup ? lookup.rows : (m.s.hits as Rec[]);
  if (type === "social" && platform) hits = hits.filter((h) => h.source_id === platform);
  let code: Code | null = null;
  let reason = "";
  if (lookup) {
    if (lookup.error) { code = "ERROR"; reason = lookup.error; }
    else if (lookup.pending) code = "RUNNING";
    else if (!lookup.rows.length) { code = "NO MATCHES IN SEARCHED COVERAGE"; reason = "Checked: stored records in this workspace (exact id, source reference or exact title). Nothing outside this workspace was searched."; }
    else {
      const exact = lookup.rows.filter((r) => r.matched_on !== "exact title");
      code = exact.length === 1 ? "EXACT KEY MATCH" : lookup.rows.length > 1 ? "AMBIGUOUS" : "CANDIDATES";
      reason = code === "EXACT KEY MATCH" ? "One record matched the exact key." : code === "AMBIGUOUS" ? `${lookup.rows.length} records match. Review each before relying on any; a shared title is not proof they describe the same thing.` : "Matched on exact title only. Treat as a candidate, not a confirmed key match.";
    }
  } else if (m.s.phase === "refused") { code = "NOT PERFORMED"; reason = "NEXAVRYN does not look up, locate, profile or follow a person. Search a public event, topic, place or institution instead."; }
  else if (m.s.plan?.clarification && m.s.phase === "planned") { code = "NEEDS SCOPE"; reason = m.s.plan.clarification; }
  else if (m.s.phase === "planned" && !eligible.length) { code = "NO ELIGIBLE SOURCES"; reason = "No connected source can answer this query type and scope, so nothing was searched. This is not a no-match."; }
  else if (m.s.phase === "failed") { code = "ERROR"; reason = m.s.error ?? "The search failed."; }
  else if (m.s.phase === "cancelled") code = "CANCELLED";
  else if (running) code = "RUNNING";
  else if (m.s.run) {
    if (!checked.length) { code = "NO ELIGIBLE SOURCES"; reason = failed.length ? "Every eligible source failed or timed out, so nothing was searched." : "No source was checked."; }
    else if (hits.length) code = failed.length ? "PARTIAL COVERAGE" : "MATCHES FOUND";
    else { code = failed.length ? "PARTIAL COVERAGE" : "NO MATCHES IN SEARCHED COVERAGE"; reason = `No matching records in the ${checked.length} source(s) checked. Sources not checked were not searched; absence is not proof nothing happened.`; }
    if (code === "PARTIAL COVERAGE" && !reason) reason = `${failed.length} eligible source(s) failed and were not searched.`;
  }
  const codeClass = code === "MATCHES FOUND" || code === "EXACT KEY MATCH" ? "ok" : code === "ERROR" || code === "NOT PERFORMED" ? "bad" : code === "RUNNING" ? "run" : "warn";
  const current = hits.find((h) => h.id === sel) ?? null;
  const runId = m.s.run?.id ?? null;
  const elapsed = started ? ((((running ? now : m.s.run?.finished_at ? new Date(m.s.run.finished_at).getTime() : now) - started) / 1000)).toFixed(1) : null;
  const pickedIds = picked.size ? [...picked] : current ? [current.id] : [];

  const pinNew = async () => {
    setPinMenu(false);
    try {
      const b = await api<{ board: { id: string } }>("/api/boards", { body: { runId: lookup ? null : runId, recordIds: pickedIds, ...(lookup ? { title: `Record key ${lookup.ref}` } : {}) } });
      router.push(`/board/${b.board.id}`);
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const pinTo = async (boardId: string) => {
    setPinMenu(false);
    try {
      const r = await api<{ added: number; alreadyOnBoard: number }>(`/api/boards/${boardId}/pin`, { body: { recordIds: pickedIds } });
      toast(`Pinned ${r.added} record(s)${r.alreadyOnBoard ? `; ${r.alreadyOnBoard} already on the board` : ""}.`);
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const draft = async () => {
    if (!runId) return;
    try {
      const r = await api<{ id: string }>("/api/reports", { body: { kind: "digest", runId } });
      router.push(`/reports/${r.id}`);
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className={`qw${inspector && current ? " with-insp" : ""}${type === "social" ? " social" : ""}`}>
      <form className="qw-bar" onSubmit={(e) => { e.preventDefault(); void run(); }} aria-label="Query">
        {!lockType && (
          <select className="select qw-type" value={type} onChange={(e) => { setType(e.target.value as QueryType); m.reset(); setLookup(null); setSel(null); }} aria-label="Query type">
            {TYPES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        )}
        <div className="qw-field">
          <SearchIcon size={16} aria-hidden className="faint" />
          <input ref={inputRef} className="qw-input" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.hint} aria-label={`${t.label} query`} maxLength={300} autoComplete="off" spellCheck={false} />
          {text && <button type="button" className="btn ghost icon sm" aria-label="Clear query" onClick={() => { setText(""); inputRef.current?.focus(); }}><X size={14} /></button>}
          <kbd className="qw-kbd" aria-hidden>/</kbd>
        </div>
        {type !== "key" && type !== "document" && (
          <select className="select qw-win" value={win} onChange={(e) => setWin(e.target.value)} aria-label="Time window">
            {WINDOWS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        )}
        {(type === "event" || type === "news" || type === "org") && (
          <select className="select qw-scope" value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Source scope">
            {SCOPES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        )}
        {running ? <button type="button" className="btn" onClick={() => void m.cancel()}>Cancel</button> : <button className="btn primary" disabled={!text.trim() || (type === "social" && !sources.loading && !connected.length)}>Run</button>}
      </form>

      <div className="qw-status" role="status" aria-live="polite">
        <span className={`qw-code ${codeClass}`}>{code ?? "READY"}</span>
        {runId && <span className="mono faint">QID {runId.slice(-10).toUpperCase()}</span>}
        {elapsed && <span className="mono faint">{elapsed}s</span>}
        {m.s.run && (
          <button type="button" className="linkish meta" onClick={() => setCoverOpen(true)}>
            {checked.length} checked · {failed.length} failed · {notChecked.length} not checked
          </button>
        )}
        {lookup && !lookup.error && <span className="meta">Scope: stored records in this workspace only</span>}
        {!code && <span className="meta">{live ? "Public research · live approved sources" : "Simulation · fictional training data"}. Public topics only; no person lookups.</span>}
        <span className="spacer" />
        {hits.length > 0 && <span className="meta">{hits.length}{m.s.run && m.s.run.counts.hits > hits.length ? ` of ${m.s.run.counts.hits}` : ""} result(s)</span>}
      </div>
      {reason && <div className={`qw-reason ${codeClass}`}>{reason}{code === "NO ELIGIBLE SOURCES" && <> <Link href="/sources">Review sources</Link>.</>}</div>}

      <div className="qw-body">
        {type === "social" && (
          <aside className="qw-plat" aria-labelledby="plat-h">
            <h3 id="plat-h" className="qw-h">Platforms</h3>
            <p className="meta" style={{ marginTop: 0 }}>{connected.length} connected of {community.length}. Posts are leads, never confirmation.</p>
            {community.map((s) => {
              const on = CONNECTED.has(s.state);
              const label = on ? "Connected" : s.state === "Unsupported" ? "Unsupported" : /key|credential|config/i.test(s.state) ? "Needs credential" : /approv/i.test(s.state) ? "Needs approved access" : s.state;
              return (
                <button key={s.manifest.id} type="button" className={`qw-pl${platform === s.manifest.id ? " on" : ""}`} disabled={!on} aria-pressed={platform === s.manifest.id} onClick={() => setPlatform(platform === s.manifest.id ? null : s.manifest.id)} title={on ? `${s.manifest.capabilities.history}. Click to filter.` : s.manifest.cannot}>
                  <span>{s.manifest.name.replace(/\s*\(.*\)$/, "")}</span>
                  <span className={`badge ${on ? "ok" : label === "Unsupported" ? "" : "warn"}`}>{label}</span>
                </button>
              );
            })}
            {!sources.loading && !connected.length && <div className="notice warn" style={{ marginTop: 8 }}>No platform is connected, so nothing can be searched.</div>}
            {text.trim() && <a className="meta" href={`https://duckduckgo.com/?q=${encodeURIComponent(text.trim())}`} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} aria-hidden /> Open this topic in your own browser (not ingested)</a>}
          </aside>
        )}

        <section className="qw-results" aria-label="Results">
          {hits.length > 0 && (
            <div className="qw-tools">
              <label className="meta row" style={{ gap: 6 }}>
                <ListFilter size={14} aria-hidden /> Sort
                <select className="select sm" value={sort} disabled={!!lookup} onChange={(e) => { const v = e.target.value as typeof sort; setSort(v); if (runId) void m.open(runId, v); }}>
                  <option value="relevance">Relevance</option><option value="newest">Newest</option><option value="official">Official first</option>
                </select>
              </label>
              <span className="meta">{picked.size ? `${picked.size} selected` : "Select rows to pin or compare"}</span>
              <span className="spacer" />
              <div style={{ position: "relative" }}>
                <button className="btn sm" disabled={!pickedIds.length} onClick={() => setPinMenu((v) => !v)} aria-expanded={pinMenu}><Pin size={14} aria-hidden /> Pin to board</button>
                {pinMenu && (
                  <div className="menu" role="menu" style={{ position: "absolute", right: 0, top: 36 }}>
                    <button role="menuitem" className="menu-item" onClick={() => void pinNew()}>New board from {pickedIds.length} record(s)</button>
                    {(boards.data ?? []).slice(0, 8).map((b) => <button key={b.id} role="menuitem" className="menu-item" onClick={() => void pinTo(b.id)}>Add to “{b.title.slice(0, 40)}”</button>)}
                  </div>
                )}
              </div>
              {runId && <button className="btn sm" disabled={picked.size !== 2} title="Select exactly two rows" onClick={async () => { try { const b = await api<{ board: { id: string } }>("/api/boards", { body: { runId, recordIds: [...picked] } }); router.push(`/board/${b.board.id}`); } catch (e) { toast((e as Error).message, "error"); } }}>Compare 2</button>}
              {runId && <button className="btn sm" onClick={() => void draft()}>Draft briefing</button>}
            </div>
          )}
          {hits.length > 0 ? (
            <table className="qw-table">
              <thead>
                <tr>
                  <th scope="col" className="c-pick"><span className="sr-only">Select</span></th>
                  <th scope="col">Title</th>
                  <th scope="col">Source</th>
                  <th scope="col">Published</th>
                  <th scope="col">State</th>
                </tr>
              </thead>
              <tbody>
                {hits.map((h) => (
                  <tr key={h.id} className={sel === h.id ? "sel" : ""} onClick={() => { setSel(h.id); setInspector(true); }} onKeyDown={(e) => { if (e.key === "Enter") { setSel(h.id); setInspector(true); } }} tabIndex={0} aria-selected={sel === h.id}>
                    <td className="c-pick" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={picked.has(h.id)} onChange={() => toggle(h.id)} aria-label={`Select ${h.title}`} /></td>
                    <td className="c-title">
                      <span className="t">{h.title}</span>
                      {h.excerpt && <span className="ex">{h.excerpt}</span>}
                    </td>
                    <td className="c-src"><span className={`chip st-${h.source_type}`}>{h.source_type}</span> {h.publisher}</td>
                    <td className="c-time mono">{ts(h.published_at, tz)}</td>
                    <td className="c-state">{h.record_status !== "current" ? h.record_status : STATE_LABEL[h.evidence_state] ?? h.evidence_state}{h.matched_on ? ` · ${h.matched_on}` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="qw-empty">
              {running ? (
                <div className="stack" style={{ gap: 6 }}>
                  <strong>Checking {eligible.length || "eligible"} source(s)…</strong>
                  <span className="meta">Results appear as each source returns. Status above reflects the actual job.</span>
                </div>
              ) : code ? null : (
                <div className="stack" style={{ gap: 10, maxWidth: 640 }}>
                  <strong>Enter a permitted query and press Run.</strong>
                  <span className="meta">{t.hint}</span>
                  <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
                    {(live
                      ? type === "key" ? [] : type === "social" ? ["wildfire", "flooding", "earthquake"] : ["earthquake last 24 hours", "coastal flood warning", "travel advisory Haiti", "known exploited vulnerability Microsoft"]
                      : type === "key" ? ["HCTO-CLOSURE-0457"] : ["Seawall Road flooding", "shelters standby", "beachfront parks closed"]
                    ).map((x) => <button key={x} type="button" className="btn sm" onClick={() => setText(x)}>{x}</button>)}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {current && inspector && (
          <aside className="qw-insp" aria-labelledby="rs-h">
            <div className="qw-insp-head">
              <span className="meta mono">RETURN SHEET</span>
              <span className="spacer" />
              <button className="btn ghost icon sm" aria-label="Hide return sheet" onClick={() => setInspector(false)}><PanelRightClose size={16} /></button>
            </div>
            <h2 id="rs-h" className="qw-insp-title">{current.title}</h2>
            <dl className="rs">
              <dt>Source</dt><dd>{current.publisher}{current.synthetic && !/fictional/i.test(current.publisher) ? " (fictional)" : ""}</dd>
              <dt>Type</dt><dd>{current.source_type}{current.category ? ` · ${current.category}` : ""}</dd>
              <dt>Published</dt><dd className="mono">{ts(current.published_at, tz)}</dd>
              <dt>Occurred</dt><dd className="mono">{current.occurred_start ? ts(current.occurred_start, tz, current.occurred_precision) : "Not stated by source"}</dd>
              <dt>Retrieved</dt><dd className="mono">{ts(current.first_retrieved_at ?? null, tz)}</dd>
              <dt>Location</dt><dd>{current.location_label ?? "Not located"}{current.location_type && current.location_type !== "none" ? ` (${current.location_type})` : ""}</dd>
              <dt>State</dt><dd>{current.record_status !== "current" ? current.record_status : STATE_LABEL[current.evidence_state] ?? current.evidence_state}</dd>
              {current.matched_on && (<><dt>Match</dt><dd>{current.matched_on}{current.external_id ? ` · ${current.external_id}` : ""}</dd></>)}
              {whyText(current.why) && (<><dt>Why matched</dt><dd>{whyText(current.why)}</dd></>)}
              <dt>Reference</dt><dd className="mono">{current.id}{current.current_version ? ` · v${current.current_version}` : ""}</dd>
            </dl>
            <div className="rs-text">{current.excerpt ?? <span className="faint">Link only. The source&apos;s terms don&apos;t allow storing an excerpt.</span>}</div>
            {current.source_type === "community" && <div className="notice warn">Unverified lead from a public post. Shares and likes are not corroboration.</div>}
            <div className="rs-actions">
              {safeHref(current.canonical_url) && <a className="btn sm" href={safeHref(current.canonical_url)!} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden /> Open source</a>}
              <button className="btn sm" onClick={() => { setPicked(new Set([current.id])); setPinMenu(true); }}><Pin size={14} aria-hidden /> Pin</button>
              {current.events?.[0] && <button className="btn sm" onClick={() => { setSelection(current.events![0]!.eventId); router.push("/dashboard"); }}>Map event</button>}
              {current.events?.[0] && <Link className="btn sm" href={`/timeline?focus=${encodeURIComponent(current.events[0].eventId)}`}>Timeline</Link>}
              <Link className="btn sm" href={`/records/${encodeURIComponent(current.id)}`}>Full record</Link>
            </div>
          </aside>
        )}
      </div>

      {coverOpen && m.s.run && (
        <div className="overlay" onClick={() => setCoverOpen(false)} onKeyDown={(e) => { if (e.key === "Escape") setCoverOpen(false); }}>
          <div className="card qw-cov" role="dialog" aria-modal="true" aria-labelledby="cov-h" onClick={(e) => e.stopPropagation()}>
            <div className="row"><h2 id="cov-h" style={{ margin: 0 }}>Coverage for this query</h2><span className="spacer" /><button className="btn ghost icon sm" aria-label="Close" autoFocus onClick={() => setCoverOpen(false)}><X size={16} /></button></div>
            {[{ h: "Checked", rows: checked }, { h: "Attempted, failed (not counted as searched)", rows: failed }, { h: "Not checked", rows: notChecked }].map((g) => (
              <section key={g.h}>
                <h3 className="qw-h">{g.h} ({g.rows.length})</h3>
                <ul className="qw-covlist">
                  {g.rows.map((c) => <li key={c.source_id}><span>{c.name}</span><span className="mono faint">{c.status}{c.returned ? ` · ${c.returned} returned` : ""}</span>{c.reason && <span className="meta">{c.reason}</span>}</li>)}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
