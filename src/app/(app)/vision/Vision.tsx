"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Circle, Loader2, Send, X } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { api } from "@/components/api";
import { useSearchMachine, type Phase } from "@/components/search/machine";
import { Results } from "@/components/search/Results";
import { Coverage } from "@/components/search/Coverage";
import { AnswerView, type AnswerT } from "@/components/Assistant";
import { MapView, type MapEvent } from "@/components/map/MapView";
import { ClaimsList, EvidenceCard, type EventDetail } from "@/components/Evidence";
import { fmtShort, fmtTime } from "@/components/format";
import { StateBadge } from "@/components/ui";

const PHASES = ["Question understood", "Sources chosen", "Retrieving", "Records normalized", "Evidence grouped", "Draft answer", "Your review"];
function phaseIndex(p: Phase, hasAnswer: boolean): number {
  if (p === "idle") return -1;
  if (p === "planning") return 0;
  if (p === "planned" || p === "refused") return 1;
  if (p === "running") return 2;
  if (p === "partial" || p === "complete" || p === "empty") return hasAnswer ? 6 : 4;
  return 2;
}

export function Vision() {
  const { caps, tz, selection, setSelection, toast } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const m = useSearchMachine();
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<AnswerT | null>(null);
  const [answering, setAnswering] = useState(false);
  const [events, setEvents] = useState<(MapEvent & { occurred_start: string | null })[]>([]);
  const [focus, setFocus] = useState<EventDetail | null>(null);
  const [anchor, setAnchor] = useState<EventDetail | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const lastQ = useRef("");
  const [lastText, setLastText] = useState("");
  const s = m.s;
  const dockRef = useRef<HTMLInputElement>(null);

  // Entry context: a selected event, a previous run, or the guided demo question.
  useEffect(() => {
    const from = params.get("from");
    if (from === "selection" && selection?.startsWith("evt_")) {
      api<EventDetail>(`/api/events/${encodeURIComponent(selection)}`).then(setAnchor, () => {});
    } else if (from === "run") {
      const last = sessionStorage.getItem("meridian.lastRun");
      if (last) void m.open(last);
    } else if (params.get("demo") && caps?.synthetic) {
      const q = "What changed in Harbor County in the last 24 hours?";
      setText(q);
      void m.plan(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caps?.synthetic]);

  const ask = useCallback(async (question: string, runId?: string | null, eventIds?: string[]) => {
    setAnswering(true);
    try {
      setAnswer(await api<AnswerT>("/api/assistant/answers", { body: { question, ...(runId ? { runId } : {}), ...(eventIds?.length ? { eventIds } : {}) } }));
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setAnswering(false);
    }
  }, [toast]);

  // When a run settles, load its events and draft the answer.
  useEffect(() => {
    if (!s.run || !["complete", "partial", "empty"].includes(s.phase)) return;
    api<{ items: (MapEvent & { occurred_start: string | null })[] }>(`/api/events?runId=${s.run.id}&limit=200`).then((r) => setEvents(r.items), () => setEvents([]));
    if (s.phase !== "empty") void ask(lastQ.current || s.run.plan.originalText, s.run.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.run?.id, s.phase]);

  // Escape closes the expanded object and returns to the previous Vision state (no new search).
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && focus) setFocus(null); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [focus]);

  const submit = async (q: string) => {
    if (!q.trim()) return;
    lastQ.current = q;
    setLastText(q);
    setAnswer(null);
    if (anchor && !s.run) return void ask(q, null, [anchor.event.id]);
    if (s.run && ["complete", "partial"].includes(s.phase)) return void ask(q, s.run.id); // follow-up over the same snapshot
    await m.plan(q);
  };
  const openEvent = async (id: string) => {
    setSelection(id);
    try { setFocus(await api<EventDetail>(`/api/events/${encodeURIComponent(id)}`)); } catch (e) { toast((e as Error).message, "error"); }
  };
  const pi = phaseIndex(s.phase, !!answer);
  const examples = caps?.synthetic
    ? ["What changed in Harbor County in the last 24 hours?", "Is Seawall Road open right now?", "What is confirmed, and what is still unknown?"]
    : ["What official hazard alerts were issued in the last 24 hours?", "Any strong earthquakes today?", "What changed in travel advisories this week?"];
  const show = (k: string) => !closed.has(k);
  const closeBtn = (k: string, label: string) => <button className="btn ghost icon sm" aria-label={`Close ${label} panel`} onClick={() => setClosed((c) => new Set(c).add(k))}><X size={14} /></button>;
  const contradictions = answer?.sections.find((x) => x.heading === "Unconfirmed")?.claims.filter((c) => c.conflicts.length) ?? [];

  return (
    <div className="vision">
      <div className="vision-q">
        <div className="row" style={{ justifyContent: "center", marginBottom: 8 }}>
          {caps?.synthetic && <span className="badge training">Training • Fictional</span>}
          <span className="badge" role="status">{s.phase === "idle" ? (anchor ? "Focused on a selected event" : "Ready") : s.phase === "running" ? "Retrieving" : s.phase}</span>
          {s.run && <span className="meta">Snapshot {fmtShort(s.run.snapshot_at, tz)}</span>}
        </div>
        <div className={`presence ${s.phase === "running" || s.phase === "planning" ? "busy" : answering ? "speaking" : "idle"}`} aria-hidden>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => <span key={i} style={{ animationDelay: `${i * 90}ms` }} />)}
        </div>
        <h1>{s.text || lastText || (anchor ? anchor.event.title : "What do you want to understand?")}</h1>
        <p className="meta" style={{ margin: 0 }}>{caps?.model.label ?? ""}. Answers cite stored public records only.</p>
      </div>
      <form className="vision-dock" onSubmit={(e) => { e.preventDefault(); void submit(text); }}>
        <label htmlFor="vision-q" className="sr-only">Ask or search</label>
        <input ref={dockRef} id="vision-q" className="input" style={{ fontSize: 16, minHeight: 46 }} placeholder={anchor || s.run ? "Ask a follow-up about this evidence" : "Ask a question about public events"} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
        <button className="btn primary lg" aria-label="Submit"><Send size={18} /></button>
        {s.phase !== "idle" && <button type="button" className="btn lg" onClick={() => { m.reset(); setAnswer(null); setEvents([]); setText(""); lastQ.current = ""; setLastText(""); }}>New</button>}
      </form>

      {s.phase === "idle" && !anchor && (
        <div className="stack" style={{ maxWidth: 820, margin: "0 auto", gap: 8 }}>
          {examples.map((x) => <button key={x} className="btn" style={{ justifyContent: "flex-start", minHeight: 44 }} onClick={() => { setText(x); void submit(x); }}>{x}</button>)}
          <p className="meta" style={{ textAlign: "center" }}>Vision lays the same evidence out around your question: answer, sources, map, time and coverage. Press Escape to close an opened item.</p>
        </div>
      )}

      {s.error && <div className="notice err" role="alert" style={{ maxWidth: 820, margin: "0 auto 16px" }}>{s.error} <button className="btn sm" onClick={() => void m.plan(s.text)}>Retry</button></div>}
      {s.phase === "refused" && s.plan && (
        <div className="notice err" role="alert" style={{ maxWidth: 820, margin: "0 auto" }}>
          <strong>Not something Nexavryn does.</strong> {s.plan.notes.join(" ")} Try a public event, an official statement, or an area instead.
        </div>
      )}

      {(s.phase !== "idle" || anchor) && s.phase !== "refused" && (
        <>
        <div className="vision-strip-wrap">
            <section className="v-strip" aria-labelledby="v-progress">
            <h2 id="v-progress" className="sr-only">Progress</h2>
            <ol className="phase-list inline">
              {PHASES.map((p, i) => (
                <li key={p} className={i < pi ? "done" : i === pi ? "active" : ""}>
                  {i < pi ? <Check size={14} aria-hidden /> : i === pi && (s.phase === "running" || answering) ? <Loader2 size={14} className="spinner" style={{ border: 0, animation: "spin 1s linear infinite" }} aria-hidden /> : <Circle size={10} aria-hidden />}
                  {p}
                </li>
              ))}
            </ol>
            {s.plan && s.phase === "planned" && (
              <div className="stack" style={{ gap: 8 }}>
                <div className="meta">Looking for: {[...s.plan.phrases.map((p) => `“${p}”`), ...s.plan.terms].join(", ") || "—"}</div>
                <div className="meta">Time: {s.plan.timeLabel ?? "any time"} · Place: {s.plan.region?.label ?? "anywhere"}</div>
                <div className="meta">{s.sources.filter((x) => x.eligible).length} sources eligible, {s.sources.filter((x) => !x.eligible).length} not searched</div>
                {s.plan.clarification && <div className="notice">{s.plan.clarification}</div>}
                <div className="row">
                  <button className="btn primary" disabled={!!s.plan.clarification || ["empty", "too-broad"].includes(s.plan.intent)} onClick={() => void m.run(s.plan!)}>Proceed</button>
                  <button className="btn" onClick={() => dockRef.current?.focus()}>Edit</button>
                  <button className="btn ghost" onClick={() => m.reset()}>Cancel</button>
                </div>
              </div>
            )}
            {s.phase === "running" && <button className="btn" onClick={() => void m.cancel()}>Cancel search</button>}
            {s.phase === "cancelled" && <div className="notice">Search cancelled. Late results from sources are discarded.</div>}
            {s.run && (
              <details className="v-srcs"><summary className="meta">{s.run.coverage.filter((c) => !["not-searched", "disabled", "not-configured", "needs-approval", "unsupported"].includes(c.status)).length} source(s) attempted · details</summary>
              <ul className="list meta" aria-label="Per-source status">
                {s.run.coverage.filter((c) => !["not-searched", "disabled", "not-configured", "needs-approval", "unsupported"].includes(c.status)).map((c) => (
                  <li key={c.source_id} className="row" style={{ padding: "3px 0" }}><span style={{ flex: 1 }}>{c.name}</span><span className={`badge ${c.status === "error" ? "error" : c.status.includes("cached") ? "warn" : "ok"}`}>{c.status}</span><span className="mono">{c.returned}</span></li>
                ))}
              </ul>
              </details>
            )}
            {s.phase === "partial" && <div className="notice">Some sources failed or are stale. Results below are partial and marked as such.</div>}
          </section>
        </div>
        <div className="vision-grid">
          <div className="vision-col center">
            <section className="card stack v-answer" aria-labelledby="v-answer">
              <h2 id="v-answer" style={{ margin: 0 }}>Answer</h2>
              {anchor && !answer && !s.run && (
                <div className="stack">
                  <div className="row"><StateBadge state={anchor.event.state} /><span className="meta">{fmtTime(anchor.event.occurred_start, tz, anchor.event.occurred_precision)}</span></div>
                  <ClaimsList d={anchor} tz={tz} />
                  <div className="row">{["What is confirmed, and what is still unknown?", "Which sources disagree?"].map((x) => <button key={x} className="btn sm" onClick={() => { setText(x); void submit(x); }}>{x}</button>)}</div>
                </div>
              )}
              {answering && <p className="meta" role="status">Drafting from stored evidence…</p>}
              {s.phase === "empty" && (
                <div className="notice">
                  No records matched within the listed coverage. That does not show nothing happened; sources outside the coverage list were not searched. Try a wider time window or fewer terms.
                </div>
              )}
              {answer && <AnswerView a={answer} onAction={(x) => {
                if (x.action === "show_timeline") router.push("/timeline");
                else if (x.action === "show_graph") router.push("/graph");
                else if (x.action === "show_public_event" && typeof x.params.eventId === "string") void openEvent(x.params.eventId);
                else if (x.action === "create_report_draft") void (async () => { try { const r = await api<{ id: string }>("/api/reports", { body: { kind: "digest", runId: s.run?.id } }); router.push(`/reports?open=${r.id}`); } catch (e) { toast((e as Error).message, "error"); } })();
                else toast(`“${x.label}” opens from its own page.`);
              }} />}
              {(s.run || anchor) && (
                <div className="row">
                  <button className="btn" onClick={async () => { try { const r = await api<{ id: string }>("/api/reports", { body: s.run ? { kind: "digest", runId: s.run.id } : { kind: "custom", eventIds: [anchor!.event.id] } }); router.push(`/reports?open=${r.id}`); } catch (e) { toast((e as Error).message, "error"); } }}>Create draft briefing</button>
                  <Link className="btn ghost" href="/dashboard">Back to map</Link>
                </div>
              )}
            </section>
            {s.run && s.hits.length > 0 && show("ev") && (
              <section className="card" aria-labelledby="v-ev" style={{ padding: 0 }}>
                <div className="row" style={{ padding: "10px 12px" }}><h2 id="v-ev" style={{ margin: 0, fontSize: 15 }}>Evidence ({s.run.counts.hits} records, {s.run.counts.groups} source groups)</h2><span className="spacer" />{closeBtn("ev", "evidence")}</div>
                <div style={{ maxHeight: 460, overflow: "auto" }}><Results hits={s.hits} selected={sel} onToggle={(id) => setSel((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; })} /></div>
              </section>
            )}
          </div>
          <div className="vision-col right">
            {show("map") && (events.length > 0 || anchor) && (
              <section className="card" aria-labelledby="v-map" style={{ padding: 0, overflow: "hidden" }}>
                <div className="row" style={{ padding: "10px 12px" }}><h2 id="v-map" style={{ margin: 0, fontSize: 15 }}>Where</h2><span className="meta">{events.filter((e) => e.anchor).length} located event(s)</span><span className="spacer" />{closeBtn("map", "map")}</div>
                <div style={{ position: "relative", height: 260 }}>
                  <MapView events={events.length ? events : anchor ? [{ ...(anchor.event as unknown as MapEvent), geometry: null, anchor: (anchor.event as unknown as { anchor: GeoJSON.Point | null }).anchor }] : []} selectedId={focus?.event.id ?? selection} onSelect={(id) => id && void openEvent(id)} initial={caps?.scenario ? { center: caps.scenario.center, zoom: 7.6 } : { center: [-40, 25], zoom: 1.2 }} scenario={!!caps?.synthetic} label="Map of the events in this answer" />
                </div>
              </section>
            )}
            {show("contra") && contradictions.length > 0 && (
              <section className="card stack" aria-labelledby="v-contra">
                <div className="row"><h2 id="v-contra" style={{ margin: 0, fontSize: 15 }}>Contradictions ({contradictions.length})</h2><span className="spacer" />{closeBtn("contra", "contradictions")}</div>
                {contradictions.map((c) => <p key={c.id} className="muted" style={{ margin: 0 }}>{c.statement}</p>)}
              </section>
            )}
            {show("time") && events.some((e) => e.occurred_start) && (
              <section className="card stack" aria-labelledby="v-time">
                <div className="row"><h2 id="v-time" style={{ margin: 0, fontSize: 15 }}>When</h2><span className="spacer" />{closeBtn("time", "time")}</div>
                <ol className="list">
                  {[...events].sort((a, b) => String(a.occurred_start).localeCompare(String(b.occurred_start))).map((e) => (
                    <li key={e.id}><button className="item" aria-current={selection === e.id ? "true" : undefined} onClick={() => void openEvent(e.id)}><span className="meta">{e.occurred_start ? fmtShort(e.occurred_start, tz) : "Time unknown"}</span><span className="item-title">{e.title}</span></button></li>
                  ))}
                </ol>
              </section>
            )}
            {s.run && show("cov") && (
              <div style={{ position: "relative" }}>
                <Coverage run={s.run} tz={tz} />
              </div>
            )}
          </div>
          {closed.size > 0 && <div style={{ gridColumn: "1 / -1" }}><button className="btn sm ghost" onClick={() => setClosed(new Set())}>Restore closed panels ({closed.size})</button></div>}
        </div>
        </>
      )}

      {focus && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setFocus(null)}>
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="focus-title" style={{ width: "min(880px, calc(100vw - 24px))" }}>
            <div className="dialog-head">
              <StateBadge state={focus.event.state} />
              <h2 id="focus-title" style={{ margin: 0, fontSize: 17 }}>{focus.event.title}</h2>
              <span className="spacer" />
              <Link className="btn sm" href={`/events/${encodeURIComponent(focus.event.id)}`}>Full page</Link>
              <button className="btn sm" onClick={() => setFocus(null)} autoFocus>Close (Esc)</button>
            </div>
            <div className="dialog-body stack">
              <ClaimsList d={focus} tz={tz} />
              {focus.evidence.map((r, i) => <EvidenceCard key={r.id} r={r} tz={tz} refLabel={`S${i + 1}`} />)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
