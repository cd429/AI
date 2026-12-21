"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { useSearchMachine } from "@/components/search/machine";
import { Results } from "@/components/search/Results";
import { coverageSummary } from "@/components/search/coverage-status";
import { SocialSignals } from "@/components/search/SocialSignals";
import { Coverage } from "@/components/search/Coverage";
import { fmtTime } from "@/components/format";
import { NotebookPicker } from "@/components/NotebookPicker";
import { api } from "@/components/api";

export function SearchPage() {
  const { caps, tz, toast } = useApp();
  const router = useRouter();
  const m = useSearchMachine();
  const [text, setText] = useState("");
  const [sort, setSort] = useState("relevance");
  const [mode, setMode] = useState("all");
  const [bbox, setBbox] = useState<number[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [pick, setPick] = useState(false);
  const [tab, setTab] = useState<"all" | "social">("all");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "social") setTab("social");
  }, []);
  const [saved, setSaved] = useState<{ id: string; name: string; query: { q: string } }[]>([]);

  useEffect(() => {
    let pending: string | null = null;
    let b: number[] | null = null;
    try {
      pending = sessionStorage.getItem("meridian.pendingQuery");
      sessionStorage.removeItem("meridian.pendingQuery");
      const pb = sessionStorage.getItem("meridian.pendingBbox");
      sessionStorage.removeItem("meridian.pendingBbox");
      b = pb ? JSON.parse(pb) : null;
    } catch {}
    if (b) setBbox(b);
    if (pending) {
      setText(pending);
      void m.plan(pending, { bbox: b, mode, sort });
    } else {
      const last = sessionStorage.getItem("meridian.lastRun");
      if (last) void m.open(last, sort);
    }
    const onQ = (e: Event) => {
      const q = (e as CustomEvent<string>).detail;
      setText(q);
      void m.plan(q, { mode, sort });
    };
    window.addEventListener("meridian:query", onQ);
    api<{ savedQueries: { id: string; name: string; query: { q: string } }[] }>("/api/saved-queries").then((r) => setSaved(r.savedQueries), () => {});
    return () => window.removeEventListener("meridian:query", onQ);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const s = m.s;
  const examples = caps?.synthetic
    ? ["What changed in Harbor County in the last 24 hours?", "seawall road closure official only", "\"Seawall Road\" -insurers", "flood warnings in Harbor County"]
    : ["earthquake last 24 hours", "coastal flood advisory official only", "travel advisory Haiti", "cyber vulnerability exploited this week"];
  const toggle = (id: string) => setSel((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const head = (
    <>
      <div className="page-head">
        <div>
          <h1>Discovery</h1>
          <p>Preview the plan, then run it. Results come from {caps?.synthetic ? "the fictional training sources" : "the local index and approved public sources"}; nothing runs without your click.</p>
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="Discovery views" style={{ marginBottom: 16 }}>
        <button role="tab" aria-selected={tab === "all"} onClick={() => setTab("all")}>All sources</button>
        <button role="tab" aria-selected={tab === "social"} onClick={() => setTab("social")}>Social Signals</button>
      </div>
    </>
  );
  if (tab === "social") return <div className="page">{head}<SocialSignals /></div>;

  return (
    <div className="page">
      {head}
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void m.plan(text, { bbox, mode, sort }); }}>
        <label className="field">
          Question or keywords
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={examples[0]} style={{ fontSize: 16 }} />
        </label>
        <div className="row">
          <label className="field" style={{ width: 180 }}>Source group
            <select className="select" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="all">All eligible</option><option value="official">Official</option><option value="news">News publishers</option><option value="community">Community</option><option value="reference">Reference</option>
            </select>
          </label>
          <label className="field" style={{ width: 160 }}>Sort
            <select className="select" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="relevance">Relevance</option><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="official">Official first</option>
            </select>
          </label>
          {bbox && <span className="badge">Area: {bbox.map((n) => n.toFixed(2)).join(", ")} <button type="button" className="btn ghost sm" onClick={() => setBbox(null)} aria-label="Clear area">×</button></span>}
          <span className="spacer" />
          <button className="btn primary" type="submit" disabled={!text.trim() || s.phase === "planning"}>Preview plan</button>
        </div>
        <div className="row meta">
          Examples:
          {examples.map((x) => <button key={x} type="button" className="btn sm ghost" onClick={() => { setText(x); void m.plan(x, { bbox, mode, sort }); }}>{x}</button>)}
        </div>
        {saved.length > 0 && (
          <div className="row meta">Saved: {saved.slice(0, 6).map((q) => <button key={q.id} type="button" className="btn sm" onClick={() => { setText(q.query.q); void m.plan(q.query.q, { bbox, mode, sort }); }}>{q.name}</button>)}</div>
        )}
      </form>

      <div style={{ height: 16 }} />
      {s.phase === "planning" && <p className="meta" role="status">Reading your question…</p>}
      {s.error && <div className="notice err" role="alert">{s.error}</div>}
      {s.phase === "refused" && s.plan && (
        <div className="notice err" role="alert">
          <strong>NEXAVRYN won&apos;t run this search.</strong> {s.plan.notes.join(" ")} It does not locate, profile or track private people. You can search public events, official statements or an area instead.
        </div>
      )}

      {s.plan && s.phase !== "refused" && (
        <section className="card stack" aria-labelledby="plan-h">
          <div className="row"><h2 id="plan-h" style={{ margin: 0 }}>Search plan</h2><span className="spacer" />{s.plan.intent !== "event-search" && <span className="badge warn">{s.plan.intent}</span>}</div>
          {s.plan.clarification && <div className="notice">{s.plan.clarification}</div>}
          <div className="grid3">
            <div><div className="meta">Looking for</div>{[...s.plan.phrases.map((p) => `“${p}”`), ...s.plan.terms].join(", ") || "—"}{s.plan.exclude.length > 0 && <div className="meta">Excluding: {s.plan.exclude.join(", ")}</div>}</div>
            <div><div className="meta">Time</div>{s.plan.timeLabel ?? "Any time"}{s.plan.since && <div className="meta">{fmtTime(s.plan.since, tz)} → {fmtTime(s.plan.until, tz)}</div>}<div className="meta">Relative to {fmtTime(s.plan.frozenNow, tz)}</div></div>
            <div><div className="meta">Place</div>{s.plan.region ? `${s.plan.region.label}${s.plan.region.match !== "exact" ? ` (${s.plan.region.match})` : ""}` : bbox ? "Selected map area" : "Anywhere"}</div>
          </div>
          {s.plan.notes.length > 0 && <ul className="meta" style={{ margin: 0 }}>{s.plan.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          {(() => {
            const modeSources = s.sources.filter((x) => (caps?.synthetic ? x.tier === "fixture" : x.tier !== "fixture"));
            const will = modeSources.filter((x) => x.eligible);
            const wont = modeSources.filter((x) => !x.eligible);
            return (
              <>
                {will.length === 0 ? (
                  <div className="notice warn" role="status">
                    <strong>No connected sources can answer this.</strong> Running it would check nothing. <Link href="/sources">Connect sources</Link>, or switch the source group.
                  </div>
                ) : (
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }} aria-label="Sources this search will check">
                    <span className="meta">Will check {will.length}:</span>
                    {will.map((x) => <span key={x.sourceId} className="badge ok" title={x.reason}>{x.name.replace(/\s*\(.*\)$/, "")} · {x.plannedStatus}</span>)}
                  </div>
                )}
                {wont.length > 0 && (
                  <details>
                    <summary className="muted">{wont.length} sources won&apos;t be checked</summary>
                    <table className="table">
                      <thead><tr><th>Source</th><th>State</th><th>Why</th></tr></thead>
                      <tbody>{wont.map((x) => <tr key={x.sourceId}><td>{x.name}</td><td><span className="badge">{x.plannedStatus}</span></td><td className="meta">{x.reason}</td></tr>)}</tbody>
                    </table>
                  </details>
                )}
              </>
            );
          })()}
          <div className="row">
            <button className="btn primary" disabled={s.phase === "running" || !!s.plan.clarification || s.plan.intent === "empty" || s.plan.intent === "too-broad"} onClick={() => void m.run(s.plan!, sort)}>Run search</button>
            {s.phase === "running" && <button className="btn" onClick={() => void m.cancel()}>Cancel</button>}
            <button className="btn ghost" onClick={async () => { const name = s.plan!.originalText.slice(0, 60); try { await api("/api/saved-queries", { body: { name, query: s.plan!.originalText } }); toast("Query saved."); } catch (e) { toast((e as Error).message, "error"); } }}>Save query</button>
            <button className="btn ghost" onClick={() => { m.reset(); setText(""); }}>Clear</button>
          </div>
        </section>
      )}

      {s.run && (
        <>
          <div style={{ height: 16 }} />
          <section className="stack" aria-labelledby="res-h">
            <div className="row">
              <h2 id="res-h" style={{ margin: 0 }}>Results</h2>
              <span className={`badge ${s.phase === "complete" ? "ok" : s.phase === "partial" || s.phase === "running" ? "warn" : s.phase === "failed" ? "error" : ""}`} role="status">{s.phase === "running" ? "Running…" : s.phase}</span>
              <span className="meta">Snapshot {fmtTime(s.run.snapshot_at, tz)}</span>
              <span className="spacer" />
              <button className="btn sm" disabled={!sel.size} onClick={() => setPick(true)}>Add {sel.size || ""} to notebook</button>
              <button className="btn sm primary" disabled={!s.run.counts.hits || s.phase === "running"} onClick={async () => { try { const b = await api<{ board: { id: string } }>("/api/boards", { body: { runId: s.run!.id } }); router.push(`/board/${b.board.id}`); } catch (e) { toast((e as Error).message, "error"); } }}>Open as board</button>
              <button className="btn sm" onClick={() => router.push("/vision?from=run")}>Ask about this</button>
              <Link className="btn sm" href={`/command`}>Show on map</Link>
            </div>
            <p className="meta" style={{ margin: 0 }}>
              {s.run.counts.hits} matched records in {s.run.counts.groups} source groups · {s.run.counts.events} events · {s.run.counts.located} located, {s.run.counts.region_only} region-only, {s.run.counts.unlocated} unlocated · {s.run.counts.official} official · {s.run.counts.retracted} retracted (shown, not counted as support)
            </p>
            {s.phase === "empty" && (coverageSummary(s.run.coverage).checked === 0 ? (
              <div className="notice warn">
                <strong>No sources were checked</strong>, so this is not a “no results” answer. <Link href="/sources">Connect sources</Link> first.
              </div>
            ) : (
              <div className="notice">
                No matching records in the {coverageSummary(s.run.coverage).checked} sources checked. That is not proof nothing happened: sources outside this list were not searched. Try fewer words or a different source group.
              </div>
            ))}
            <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.6fr) minmax(280px, 1fr)", alignItems: "start" }}>
              <div className="card" style={{ padding: 0 }}><Results hits={s.hits} selected={sel} onToggle={toggle} /></div>
              <Coverage run={s.run} tz={tz} />
            </div>
          </section>
        </>
      )}
      {pick && <NotebookPicker recordIds={[...sel]} onClose={() => setPick(false)} />}
    </div>
  );
}
