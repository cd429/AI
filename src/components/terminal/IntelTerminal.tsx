"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, ExternalLink, Mic, MicOff, Square } from "lucide-react";
import { useApp } from "../AppContext";
import { api, idemKey, getPurpose, setPurpose } from "../api";
import { safeHref } from "../Evidence";
import { STATE_LABEL } from "../format";
import { AnswerView, type AnswerT } from "../Assistant";
import { MapView, type MapEvent } from "../map/MapView";
import type { Eligibility, Hit, Plan, Run } from "../search/machine";
import { coverageKind } from "../search/coverage-status";
import { ACTION_LABEL, interpret, type TerminalAction } from "@/modules/assistant/commands";

/**
 * Universal intelligence terminal: the home screen. Each request is interpreted into one allowlisted action, the
 * action really runs (search, lookup, board, briefing…), and the result prints as a structured response sheet.
 * Context (last result set, selection, focus) carries between requests. Original design; public sources and this
 * workspace only; not connected to any government or law-enforcement system.
 */

type Rec = Hit & { raw_meta?: { identifiers?: Record<string, unknown>; fields?: Record<string, unknown>; recordKind?: string } | null; source_updated_at?: string | null; first_retrieved_at?: string | null; matched_on?: string; external_id?: string | null; current_version?: number; occurred_end?: string | null };
type Code = "MATCHES FOUND" | "NO MATCHES IN SEARCHED COVERAGE" | "NO ELIGIBLE SOURCES" | "PARTIAL COVERAGE" | "ERROR" | "NOT PERFORMED" | "NEEDS SCOPE" | "WORKING" | "EXACT KEY MATCH" | "CANDIDATES" | "AMBIGUOUS" | "DONE" | "NEEDS RESULTS";
type Sheet =
  | { t: "results"; runId: string | null; query: string; records: Rec[]; total: number; checked: string[]; failed: string[]; notChecked: number; next: number | null; scope?: string; progress?: { name: string; status: string; n: number }[]; names?: Record<string, string> }
  | { t: "sources"; records: Rec[] }
  | { t: "return"; ref: string; records: Rec[]; code: string; scope: string }
  | { t: "compare"; a: Rec; b: Rec }
  | { t: "timeline"; records: Rec[] }
  | { t: "map"; events: MapEvent[]; total: number }
  | { t: "answer"; answer: AnswerT; only?: "unverified" }
  | { t: "link"; href: string; label: string; detail: string }
  | { t: "help" }
  | { t: "text"; text: string };
interface Turn { n: number; at: string; input: string; action: TerminalAction; interpretedAs: string; code: Code; note?: string; sheet?: Sheet }

const SS = "nexavryn.terminal.v1";
const HELP_LINES = [
  ["Ask or search", "coastal flood warnings last 48 hours · news about the transit strike · social posts about wildfire"],
  ["Exact identifier (live registries)", "CVE-2024-3094 · LEI 969500WVQ16LAMI5J506 · DOI 10.1088/0034-4885/67/8/r03 · ROR 03vek6s52 · F-1671-2024 (FDA recall) · 2026-09974 (Federal Register)"],
  ["Public records", "salmonella recalls · Federal Register notices about drones · companies named Acme · research on wildfire smoke"],
  ["Training mode", "SIM-0042 · NAME J. Ardent · fictional registry only; live mode never builds profiles of private people"],
  ["Follow-ups", "Show me the original sources · Compare these records · Show the event timeline · Show it on the map"],
  ["Analysis", "Summarize the available evidence · Show me what remains unverified"],
  ["Workspace", "Open the investigation board · Arrange the board by source · Generate a briefing"],
  ["Context", "Search public reports about this incident (uses the record you selected) · more · clear"],
];

function ts(iso: string | null | undefined, tz: string, precision = "exact") {
  if (!iso) return "not stated";
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  if (["date", "date-only", "day"].includes(precision)) return `${date} (date only)`;
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false, timeZoneName: "short" }).format(d);
  return `${date} ${time}${precision === "approximate" ? " ≈" : ""}`;
}
const codeClass = (c: Code) => (c === "MATCHES FOUND" || c === "EXACT KEY MATCH" || c === "DONE" ? "ok" : c === "ERROR" || c === "NOT PERFORMED" ? "bad" : c === "WORKING" ? "run" : "warn");

type SpeechRec = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

export function IntelTerminal() {
  const { tz, caps, toast, setSelection } = useApp();
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [line, setLine] = useState("");
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState<Rec | null>(null);
  const [hist, setHist] = useState<string[]>([]);
  const [hi, setHi] = useState(-1);
  const [listening, setListening] = useState(false);
  const [voiceOk, setVoiceOk] = useState<boolean | null>(null);
  const counter = useRef(0);
  const screen = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const rec = useRef<SpeechRec | null>(null);
  const live = !caps?.synthetic;
  const modeKey = `${SS}.${caps?.mode ?? "x"}`;

  // Restore this session's conversation (browser session only).
  const restored = useRef<string | null>(null);
  useEffect(() => {
    if (!caps || restored.current === modeKey) return;
    restored.current = modeKey;
    try {
      const v = JSON.parse(sessionStorage.getItem(modeKey) ?? "null") as { turns: Turn[]; focus: Rec | null } | null;
      setTurns(v?.turns ?? []);
      setFocus(v?.focus ?? null);
      counter.current = v?.turns.at(-1)?.n ?? 0;
    } catch {}
  }, [caps, modeKey]);
  useEffect(() => {
    if (restored.current !== modeKey) return;
    try { sessionStorage.setItem(modeKey, JSON.stringify({ turns: turns.slice(-20).filter((t) => t.code !== "WORKING"), focus })); } catch {}
  }, [turns, focus, modeKey]);
  useEffect(() => { screen.current?.scrollTo({ top: screen.current.scrollHeight, behavior: "smooth" }); }, [turns.length, busy]);
  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    setVoiceOk(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  const lastResults = [...turns].reverse().find((t) => t.sheet?.t === "results")?.sheet as Extract<Sheet, { t: "results" }> | undefined;
  const ctxRecords = lastResults?.records ?? [];
  const chosen = () => (picked.size ? ctxRecords.filter((r) => picked.has(r.id)) : []);

  const push = (t: Omit<Turn, "n" | "at">) => {
    const n = ++counter.current;
    setTurns((l) => [...l.slice(-30), { ...t, n, at: new Date().toISOString() }]);
    return n;
  };
  const patch = (n: number, p: Partial<Turn>) => setTurns((l) => l.map((x) => (x.n === n ? { ...x, ...p } : x)));

  const runSearch = async (n: number, text: string, mode: string) => {
    const p = await api<{ plan: Plan; sources: Eligibility[] }>("/api/search/plan", { body: { text, mode } });
    if (p.plan.intent === "restricted") return patch(n, { code: "NOT PERFORMED", note: "NEXAVRYN does not look up, locate, profile or follow a real person. Ask about a public event, topic, place or institution instead. Fictional name searches work in the training workspace." });
    if (p.plan.clarification) return patch(n, { code: "NEEDS SCOPE", note: p.plan.clarification });
    const eligible = p.sources.filter((s) => s.eligible);
    if (!eligible.length) return patch(n, { code: "NO ELIGIBLE SOURCES", note: "No connected source can answer this, so nothing was searched. This is not a no-match.", sheet: { t: "link", href: "/sources", label: "Review sources", detail: `${p.sources.length} sources considered, none eligible.` } });
    patch(n, { note: `Checking ${eligible.length} source(s): ${eligible.slice(0, 6).map((s) => s.name.replace(/\s*\(.*\)$/, "")).join(", ")}${eligible.length > 6 ? "…" : ""}` });
    let run = await api<Run>("/api/search/runs", { body: { plan: p.plan, idempotencyKey: idemKey("term") } });
    const progress = (r: Run) => r.coverage.filter((c) => c.status !== "not searched" && c.checked_at !== null || c.status === "querying").map((c) => ({ name: c.name.replace(/\s*\(.*\)$/, ""), status: c.status, n: c.accepted }));
    // Stream: show records as each source answers, grouped by source.
    for (let i = 0; i < 30 && (run.status === "running" || run.status === "queued"); i++) {
      const part = await api<{ items: Rec[]; nextCursor: number | null }>(`/api/search/runs/${run.id}/results?limit=40&sort=relevance`);
      patch(n, { note: `Results arriving · ${run.coverage.filter((c) => c.status === "querying").length} source(s) still answering`, sheet: { t: "results", runId: run.id, query: text, records: part.items, total: part.items.length, checked: [], failed: [], notChecked: 0, next: null, progress: progress(run), names: namesOf(run) } });
      await new Promise((r) => setTimeout(r, Math.min(900 + i * 300, 3000)));
      run = await api<Run>(`/api/search/runs/${run.id}`);
    }
    const res = await api<{ items: Rec[]; nextCursor: number | null }>(`/api/search/runs/${run.id}/results?limit=40&sort=relevance`);
    const checked = run.coverage.filter((c) => coverageKind(c.status) === "checked").map((c) => c.name.replace(/\s*\(.*\)$/, ""));
    const failed = run.coverage.filter((c) => coverageKind(c.status) === "failed").map((c) => `${c.name.replace(/\s*\(.*\)$/, "")} (${c.status})`);
    const notChecked = run.coverage.filter((c) => coverageKind(c.status) === "not-checked").length;
    const sheet: Sheet = { t: "results", runId: run.id, query: text, records: res.items, total: run.counts.hits, checked, failed, notChecked, next: res.nextCursor, names: namesOf(run) };
    setPicked(new Set());
    if (!checked.length) return patch(n, { code: "NO ELIGIBLE SOURCES", note: "Every eligible source failed or timed out, so nothing was searched.", sheet });
    if (!run.counts.hits) return patch(n, { code: failed.length ? "PARTIAL COVERAGE" : "NO MATCHES IN SEARCHED COVERAGE", note: `No matching records in the ${checked.length} source(s) checked. Absence here is not proof nothing happened.`, sheet });
    const conflicts = res.items.filter((r) => r.evidence_state === "disputed" || r.record_status === "corrected" || r.record_status === "superseded").length;
    patch(n, { code: failed.length ? "PARTIAL COVERAGE" : "MATCHES FOUND", note: `${run.counts.hits} record(s) in ${run.counts.groups} source group(s), ${run.counts.official} official${conflicts ? `; ${conflicts} disputed, corrected or superseded in this page` : ""}.`, sheet });
  };

  const exec = async (raw: string) => {
    const pm = raw.trim().match(/^(purpose|case)[:\s]+(.{2,300})$/i);
    if (pm) {
      const cur = getPurpose();
      if (pm[1]!.toLowerCase() === "purpose") setPurpose(pm[2]!, cur.caseRef); else setPurpose(cur.purpose, pm[2]!);
      push({ input: raw, action: { kind: "help" }, interpretedAs: pm[1]!.toLowerCase() === "purpose" ? "Set investigative purpose" : "Set case reference", code: "DONE", note: "Recorded for this session. It is sent with every search and lookup and written to the audit log." });
      return;
    }
    const action = interpret(raw, { hasResults: ctxRecords.length > 0, focusTitle: focus?.title ?? chosen()[0]?.title ?? null, lastQuery: lastResults?.query ?? null });
    const interpretedAs = action.kind === "search" ? `${ACTION_LABEL.search}${action.mode !== "all" ? ` (${action.mode})` : ""}: “${action.text}”${action.usedContext ? " (topic taken from your current focus)" : ""}` : action.kind === "lookup" ? `${ACTION_LABEL.lookup}: ${action.ref}` : ACTION_LABEL[action.kind];
    if (action.kind === "clear") { setTurns([]); setFocus(null); setPicked(new Set()); return; }
    const n = push({ input: raw, action, interpretedAs, code: "WORKING" });
    setBusy(true);
    try {
      switch (action.kind) {
        case "help": return patch(n, { code: "DONE", sheet: { t: "help" } });
        case "needs-results": return patch(n, { code: "NEEDS RESULTS", note: `“${action.wanted}” works on a result set. Run a search or a record lookup first.` });
        case "search": return await runSearch(n, action.text, action.mode);
        case "lookup": {
          const r = await api<{ candidates: Rec[]; scope: string; live: { provider: string; kind: string; status: string; message?: string } | null }>(`/api/records/lookup?ref=${encodeURIComponent(action.ref)}`);
          const exact = r.candidates.filter((c) => c.matched_on === "record id" || c.matched_on === "source reference");
          const code: Code = !r.candidates.length ? "NO MATCHES IN SEARCHED COVERAGE" : exact.length === 1 && r.candidates.length === 1 ? "EXACT KEY MATCH" : r.candidates.length > 1 ? "AMBIGUOUS" : "CANDIDATES";
          if (r.candidates[0]) setFocus(r.candidates[0]);
          return patch(n, {
            code,
            note: !r.candidates.length ? (r.live ? `Queried ${r.live.provider} live for this ${r.live.kind}: ${r.live.status}${r.live.message ? ` (${r.live.message})` : ""}. No record returned.` : "Checked stored records (exact id, source reference, exact title). The reference is not a recognised registry identifier, so no live registry was queried.") : r.live && code === "EXACT KEY MATCH" ? `Retrieved live from ${r.live.provider} by ${r.live.kind}.` : code === "AMBIGUOUS" ? "Several records match. Review each; a shared title or name is not proof they describe the same thing." : code === "CANDIDATES" ? "Matched on title or fictional name only: a candidate, not a confirmed key." : "One record matched the exact key.",
            sheet: { t: "return", ref: action.ref, records: r.candidates, code, scope: r.scope },
          });
        }
        case "more": {
          if (!lastResults?.runId || lastResults.next == null) return patch(n, { code: "DONE", note: "No more results in this set." });
          const res = await api<{ items: Rec[]; nextCursor: number | null }>(`/api/search/runs/${lastResults.runId}/results?limit=40&sort=relevance&cursor=${lastResults.next}`);
          return patch(n, { code: "DONE", sheet: { ...lastResults, records: res.items, next: res.nextCursor } });
        }
        case "sources": {
          const rs = chosen().length ? chosen() : ctxRecords;
          return patch(n, { code: "DONE", note: `${rs.length} record(s) from ${new Set(rs.map((r) => r.publisher)).size} publisher(s). Links open the original material.`, sheet: { t: "sources", records: rs } });
        }
        case "compare": {
          const rs = chosen().length >= 2 ? chosen() : focus && ctxRecords.length > 1 ? [focus, ...ctxRecords.filter((r) => r.id !== focus.id)] : ctxRecords;
          if (rs.length < 2) return patch(n, { code: "NEEDS RESULTS", note: "Comparison needs two records. Select two rows with their checkboxes." });
          return patch(n, { code: "DONE", note: chosen().length >= 2 ? "Comparing your two selected records." : "Comparing the first two records in the current set. Select rows to choose others.", sheet: { t: "compare", a: rs[0]!, b: rs[1]! } });
        }
        case "timeline": {
          const rs = [...ctxRecords].sort((a, b) => String(a.occurred_start ?? a.published_at).localeCompare(String(b.occurred_start ?? b.published_at)));
          return patch(n, { code: "DONE", note: "Ordered by when things happened where the source says; otherwise by publication time (marked).", sheet: { t: "timeline", records: rs } });
        }
        case "map": {
          if (!lastResults?.runId) return patch(n, { code: "NEEDS RESULTS", note: "The map needs a search result set (record lookups have no shared location)." });
          const ev = await api<{ items: MapEvent[] }>(`/api/events?runId=${lastResults.runId}&located=true&limit=300`);
          return patch(n, { code: ev.items.length ? "DONE" : "NO MATCHES IN SEARCHED COVERAGE", note: ev.items.length ? `${ev.items.length} located event(s) from this result set. Vague source locations are shown as areas, not points.` : "None of these results has a public location to map.", sheet: { t: "map", events: ev.items, total: ev.items.length } });
        }
        case "summarize":
        case "unverified": {
          const q = action.kind === "unverified" ? "What is confirmed, and what is still unknown?" : lastResults?.query ?? "Summarize the evidence";
          const a = await api<AnswerT>("/api/assistant/answers", { body: { question: q, ...(lastResults?.runId ? { runId: lastResults.runId } : {}) } });
          return patch(n, { code: "DONE", note: a.provider.kind === "deterministic" ? "Assembled from stored records by evidence rules (no AI model). Every claim cites its source." : `Written by ${a.provider.model}; claims and citations are checked against stored records.`, sheet: { t: "answer", answer: a, ...(action.kind === "unverified" ? { only: "unverified" as const } : {}) } });
        }
        case "board": {
          const ids = chosen().map((r) => r.id);
          if (!lastResults?.runId && !ids.length && !ctxRecords.length) return patch(n, { code: "NEEDS RESULTS", note: "Run a search first." });
          const b = await api<{ board: { id: string } }>("/api/boards", { body: { runId: lastResults?.runId ?? null, ...(ids.length ? { recordIds: ids } : !lastResults?.runId ? { recordIds: ctxRecords.map((r) => r.id), title: lastResults?.query } : {}) } });
          patch(n, { code: "DONE", note: `Board created${action.layout ? `, arranged ${action.layout === "source" ? "by source" : action.layout === "chronology" ? "chronologically" : "around the question"}` : ""}. Opening it now.`, sheet: { t: "link", href: `/board/${b.board.id}${action.layout ? `?layout=${action.layout}` : ""}`, label: "Open board", detail: ids.length ? `${ids.length} selected record(s)` : "Top results of this search" } });
          router.push(`/board/${b.board.id}${action.layout ? `?layout=${action.layout}` : ""}`);
          return;
        }
        case "briefing": {
          if (!lastResults?.runId) return patch(n, { code: "NEEDS RESULTS", note: "A briefing is built from a search snapshot. Run a search first." });
          const r = await api<{ id: string }>("/api/reports", { body: { kind: "digest", runId: lastResults.runId } });
          return patch(n, { code: "DONE", note: "Draft briefing created from this search snapshot. It cites every finding and waits for your review before export.", sheet: { t: "link", href: `/reports/${r.id}`, label: "Open briefing draft", detail: `Built from “${lastResults.query}”` } });
        }
      }
    } catch (e) {
      const c = (e as { code?: string }).code;
      patch(n, { code: c === "policy_denied" || c === "forbidden" ? "NOT PERFORMED" : "ERROR", note: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const submit = async (text = line) => {
    const t = text.trim();
    if (!t || busy) return;
    setHist((h) => [t, ...h.filter((x) => x !== t)].slice(0, 40));
    setHi(-1);
    setLine("");
    await exec(t);
    input.current?.focus();
  };
  const submitRef = useRef(submit);
  useEffect(() => { submitRef.current = submit; });

  const toggleVoice = useCallback(() => {
    if (listening) { rec.current?.stop(); return; }
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return toast("Voice input isn't available in this browser. Typing works everywhere.", "error");
    try {
      if (!localStorage.getItem("nexavryn.voice.ok")) {
        toast("Voice uses your browser's speech service, which may send audio to the browser maker. It listens only while the mic button is on.");
        localStorage.setItem("nexavryn.voice.ok", "1");
      }
    } catch {}
    const r = new Ctor();
    r.lang = "en-US"; r.interimResults = true; r.continuous = false;
    let finalText = "";
    r.onresult = (e) => {
      let interim = "";
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i]!;
        if (res.isFinal) finalText += res[0]!.transcript; else interim += res[0]!.transcript;
      }
      setLine((finalText + interim).trim());
    };
    r.onend = () => { setListening(false); if (finalText.trim()) void submitRef.current(finalText.trim()); };
    r.onerror = (e) => { setListening(false); if (e.error !== "no-speech" && e.error !== "aborted") toast(`Voice input stopped: ${e.error}`, "error"); };
    rec.current = r;
    setListening(true);
    r.start();
  }, [listening, toast]);

  const chips = ctxRecords.length
    ? ["Show me the original sources", picked.size === 2 ? "Compare these records" : "Compare these records", "Show the event timeline", "Show it on the map", "Show me what remains unverified", "Summarize the available evidence", "Open the investigation board", "Generate a briefing"]
    : live
      ? ["Strong earthquakes this week", "Salmonella recalls", "Federal Register notices about drones", "CVE-2024-3094", "Research on wildfire smoke", "Social posts about wildfire"]
      : ["What changed in Harbor County in the last 24 hours?", "SIM-0042", "NAME J. Ardent", "Seawall Road flooding", "Social posts about Seawall Road"];

  return (
    <div className="it">
      <div className="it-head">
        <span className="it-brand">NEXAVRYN</span>
        <span className="it-sub">Intelligence terminal</span>
        <span className={`badge ${live ? "" : "training"}`}>{live ? "Public research · approved sources" : "Training · fictional records"}</span>
        <span className="spacer" />
        <span className="meta" title={caps?.model.reason}>{caps?.model.provider === "deterministic" ? "Command interpreter: rules (no AI model)" : caps?.model.label}</span>
      </div>

      <div className="it-screen" ref={screen} role="log" aria-live="polite" aria-label="Conversation">
        {!turns.length && (
          <div className="it-idle">
            <div className={`presence ${busy ? "busy" : "idle"}`} aria-hidden>{[0, 1, 2, 3, 4, 5, 6].map((i) => <span key={i} style={{ animationDelay: `${i * 90}ms` }} />)}</div>
            <h1>What are we investigating?</h1>
            <p className="muted">Ask a question, name a public event, organization or topic, or enter a record key. I search the approved sources, return a structured sheet, and can take it from there: sources, comparison, timeline, map, board, briefing.</p>
            <p className="meta">Public sources and your own records only. NEXAVRYN does not look up private people and is not connected to any government or law-enforcement system.</p>
          </div>
        )}
        {turns.map((t) => (
          <section key={t.n} className={`it-turn c-${codeClass(t.code)}`} aria-label={`Request ${t.n}`}>
            <div className="it-q"><span className="it-qn mono">{String(t.n).padStart(3, "0")}</span><span>{t.input}</span></div>
            <div className="it-a">
              <div className="it-meta">
                <span className={`qw-code ${codeClass(t.code)}`}>{t.code}</span>
                <span className="meta">{t.interpretedAs}</span>
                <span className="spacer" />
                <span className="mono faint">{ts(t.at, tz)}</span>
              </div>
              {t.note && <p className="it-note">{t.code === "WORKING" && <span className="blink" aria-hidden>▍</span>}{t.note}</p>}
              {t.sheet && <SheetView s={t.sheet} tz={tz} picked={picked} setPicked={setPicked} focus={focus} setFocus={setFocus} onOpenEvent={(id) => { setSelection(id); router.push("/dashboard"); }} />}
            </div>
          </section>
        ))}
      </div>

      <div className="it-dock">
        <div className="it-chips" role="group" aria-label="Suggested next steps">
          {chips.map((c) => <button key={c} type="button" className="btn sm" disabled={busy} onClick={() => void submit(c)}>{c}</button>)}
          {picked.size > 0 && <span className="meta">{picked.size} selected</span>}
        </div>
        <form className="it-input" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <span className="it-prompt mono" aria-hidden>&gt;</span>
          <label htmlFor="it-line" className="sr-only">Ask, search or give a command</label>
          <textarea
            id="it-line"
            ref={input}
            rows={1}
            value={line}
            onChange={(e) => setLine(e.target.value)}
            maxLength={500}
            placeholder={listening ? "Listening…" : focus ? `Ask about “${focus.title.slice(0, 60)}”, or start a new search` : "Ask a question, search a public topic, or enter a record key"}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(); }
              if (e.key === "ArrowUp" && !line.includes("\n") && hist.length) { e.preventDefault(); const k = Math.min(hi + 1, hist.length - 1); setHi(k); setLine(hist[k]!); }
              if (e.key === "ArrowDown" && hi >= 0) { e.preventDefault(); const k = hi - 1; setHi(k); setLine(k >= 0 ? hist[k]! : ""); }
              if (e.key === "Escape") setLine("");
            }}
          />
          {voiceOk && (
            <button type="button" className={`btn icon ${listening ? "primary" : "ghost"}`} onClick={toggleVoice} aria-pressed={listening} aria-label={listening ? "Stop voice input" : "Start voice input"} title="Voice input (browser speech service; only while on)">
              {listening ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
          )}
          {busy ? <button type="button" className="btn icon" disabled aria-label="Working"><Square size={14} /></button> : <button className="btn primary icon" disabled={!line.trim()} aria-label="Send"><ArrowUp size={18} /></button>}
        </form>
        <div className="it-foot meta">Enter to send · Shift+Enter new line · ↑ history · “help” for commands{focus ? <> · Focus: <button type="button" className="linkish" onClick={() => setFocus(null)}>{focus.title.slice(0, 50)} ✕</button></> : null}</div>
      </div>
    </div>
  );
}

function SheetView({ s, tz, picked, setPicked, focus, setFocus, onOpenEvent }: { s: Sheet; tz: string; picked: Set<string>; setPicked: (f: (p: Set<string>) => Set<string>) => void; focus: Rec | null; setFocus: (r: Rec) => void; onOpenEvent: (id: string) => void }) {
  if (s.t === "help")
    return (
      <dl className="it-help">
        {HELP_LINES.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
    );
  if (s.t === "text") return <p>{s.text}</p>;
  if (s.t === "return") return <ReturnSheet s={s} tz={tz} focus={focus} setFocus={setFocus} />;
  if (s.t === "link") return <div className="it-link"><Link className="btn primary sm" href={s.href}>{s.label}</Link><span className="meta">{s.detail}</span></div>;
  if (s.t === "answer") {
    if (s.only === "unverified") {
      const secs = s.answer.sections.filter((x) => x.heading === "Unconfirmed" || x.heading === "Gaps" || x.heading === "Corrected or withdrawn");
      if (!secs.length) return <p className="muted">No unconfirmed, disputed or corrected claims in this evidence set. That covers only the sources checked.</p>;
      return <AnswerView a={{ ...s.answer, sections: secs, shortAnswer: `${secs.reduce((a, x) => a + x.claims.length, 0)} claim(s) are unconfirmed, disputed, corrected or lack evidence.` }} />;
    }
    return <AnswerView a={s.answer} />;
  }
  if (s.t === "map") return <div className="it-map"><MapView events={s.events} selectedId={null} onSelect={(id) => id && onOpenEvent(id)} initial={{ center: [-40, 25], zoom: 1 }} fitBbox={bboxOf(s.events)} scenario={false} label="Map of located events in this result set" /></div>;
  if (s.t === "compare") {
    const rows: [string, (r: Rec) => string][] = [
      ["Source", (r) => r.publisher], ["Type", (r) => r.source_type], ["Published", (r) => ts(r.published_at, tz)], ["Occurred", (r) => (r.occurred_start ? ts(r.occurred_start, tz, r.occurred_precision) : "not stated")],
      ["Location", (r) => r.location_label ?? "not located"], ["State", (r) => (r.record_status !== "current" ? r.record_status : STATE_LABEL[r.evidence_state] ?? r.evidence_state)], ["Reference", (r) => r.id],
    ];
    const same = s.a.syndication_group && s.a.syndication_group === s.b.syndication_group;
    return (
      <div className="it-cmp">
        {same && <div className="notice warn">Same syndication group: these are copies of one report and count as one source.</div>}
        <table className="qw-table">
          <thead><tr><th scope="col">Field</th><th scope="col">{s.a.title}</th><th scope="col">{s.b.title}</th></tr></thead>
          <tbody>
            {rows.map(([k, f]) => <tr key={k} className={f(s.a) !== f(s.b) ? "diff" : ""}><th scope="row" className="mono">{k}</th><td>{f(s.a)}</td><td>{f(s.b)}</td></tr>)}
            <tr><th scope="row" className="mono">Text</th><td>{s.a.excerpt ?? "link only"}</td><td>{s.b.excerpt ?? "link only"}</td></tr>
          </tbody>
        </table>
        <p className="meta">Highlighted rows differ. Differences are not resolved automatically; check the originals.</p>
      </div>
    );
  }
  if (s.t === "timeline")
    return (
      <ol className="it-tl">
        {s.records.map((r) => (
          <li key={r.id}>
            <span className="mono">{r.occurred_start ? ts(r.occurred_start, tz, r.occurred_precision) : `${ts(r.published_at, tz)} (published)`}</span>
            <span>{r.title}</span>
            <span className="meta">{r.publisher}</span>
          </li>
        ))}
      </ol>
    );
  // results and sources
  const recs = s.records;
  return (
    <div className="it-res">
      {s.t === "results" && (
        <div className="it-cov meta">
          Checked: {s.checked.join(", ") || "none"}
          {s.failed.length > 0 && <> · <span className="warn-t">Failed (not searched): {s.failed.join(", ")}</span></>}
          {s.notChecked > 0 && <> · Not checked: {s.notChecked}</>}
          {s.total > recs.length && <> · Showing {recs.length} of {s.total} (say “more”)</>}
        </div>
      )}
      {s.t === "results" && s.progress && s.progress.length > 0 && (
        <ul className="it-prog" aria-live="polite">
          {s.progress.map((p) => <li key={p.name} className={p.status === "querying" ? "run" : /error|timeout|rate|denied/.test(p.status) ? "bad" : "ok"}><span>{p.name}</span><span className="mono">{p.status === "querying" ? "…" : `${p.status} · ${p.n}`}</span></li>)}
        </ul>
      )}
      {groupBySource(recs, s.t === "results" ? s.names : undefined).map(([src, list]) => (
        <section key={src} className="it-grp">
          {s.t === "results" && <header className="it-grp-h"><strong>{list[0]!.publisherGroup}</strong><span className="meta">{list.length} record(s) · {Array.from(new Set(list.map((x) => x.r.category).filter(Boolean))).slice(0, 4).join(" · ")}</span></header>}
          {list.map(({ r, i }) => {
        const href = safeHref(r.canonical_url);
        const st = r.record_status !== "current" ? r.record_status : STATE_LABEL[r.evidence_state] ?? r.evidence_state;
        return (
          <article key={r.id} className={`it-rec${focus?.id === r.id ? " focus" : ""}`}>
            {s.t === "results" && <input type="checkbox" checked={picked.has(r.id)} onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} aria-label={`Select ${r.title}`} />}
            <div className="it-rec-body">
              <button type="button" className="it-rec-t" onClick={() => setFocus(r)} title="Focus on this record for follow-up questions">
                <span className="mono faint">{String(i + 1).padStart(2, "0")}</span> {r.title}
              </button>
              <div className="it-rec-f">
                <span className={`chip st-${r.source_type}`}>{r.source_type}</span>
                <span>{r.publisher}{r.synthetic && !/fictional/i.test(r.publisher) ? " (fictional)" : ""}</span>
                <span className="mono">PUB {ts(r.published_at, tz)}</span>
                {r.occurred_start && <span className="mono">OCC {ts(r.occurred_start, tz, r.occurred_precision)}</span>}
                <span>{r.location_label ?? "not located"}</span>
                <span className={/disputed|corrected|superseded|retracted|unverified/i.test(st) ? "warn-t" : ""}>{st}</span>
                {r.matched_on && <span>match: {r.matched_on}</span>}
              </div>
              {s.t === "sources" ? (
                <div className="it-rec-x">{href ? <a href={href} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} aria-hidden /> {href.replace(/^https:\/\//, "").slice(0, 90)}</a> : <span className="faint">No public link for this record.</span>}</div>
              ) : (
                <>
                  {r.excerpt && <p className="it-rec-x">{r.excerpt}</p>}
                  <div className="it-rec-a">
                    {href && <a href={href} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} aria-hidden /> Original</a>}
                    <Link href={`/records/${encodeURIComponent(r.id)}`}>Full record</Link>
                    {r.events?.[0] && <button type="button" className="linkish" onClick={() => onOpenEvent(r.events![0]!.eventId)}>Map event</button>}
                  </div>
                </>
              )}
            </div>
          </article>
        );
          })}
        </section>
      ))}
    </div>
  );
}

function namesOf(run: Run): Record<string, string> {
  return Object.fromEntries(run.coverage.map((c) => [c.source_id, c.name]));
}
function groupBySource(recs: Rec[], names?: Record<string, string>): [string, { r: Rec; i: number; publisherGroup: string }[]][] {
  const m = new Map<string, { r: Rec; i: number; publisherGroup: string }[]>();
  recs.forEach((r, i) => {
    const key = r.source_id ?? r.publisher;
    const label = names?.[key] ?? (r.source_id ? r.source_id.replace(/-/g, " ").toUpperCase() : r.publisher);
    if (!m.has(key)) m.set(key, []);
    m.get(key)!.push({ r, i, publisherGroup: label });
  });
  return Array.from(m.entries());
}

function bboxOf(evs: MapEvent[]): [number, number, number, number] | null {
  const pts = evs.map((e) => (e as MapEvent & { anchor?: GeoJSON.Point | null }).anchor?.coordinates).filter((c): c is number[] => !!c && c.length >= 2);
  if (!pts.length) return null;
  const xs = pts.map((c) => c[0]!), ys = pts.map((c) => c[1]!);
  return [Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1];
}

const UNKNOWN = "UNKNOWN";
function fmtVal(v: unknown): string {
  if (v === null || v === undefined || v === "") return UNKNOWN;
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}
/** Professional return sheet for an exact lookup. A possible match is never presented as a confirmed identity. */
function ReturnSheet({ s, tz, focus, setFocus }: { s: Extract<Sheet, { t: "return" }>; tz: string; focus: Rec | null; setFocus: (r: Rec) => void }) {
  const recs = s.records;
  if (!recs.length) return <p className="meta">{s.scope}</p>;
  const fieldKeys = Array.from(new Set(recs.flatMap((r) => Object.keys(r.raw_meta?.fields ?? {}))));
  const differs = (k: string) => recs.length > 1 && new Set(recs.map((r) => fmtVal(r.raw_meta?.fields?.[k]))).size > 1;
  const possible = s.code !== "EXACT KEY MATCH";
  return (
    <div className="rs-sheet">
      {possible && <div className="notice warn">POSSIBLE MATCH ONLY. These records share the reference or a name. That is not a confirmed identity; verify against the issuing source.</div>}
      <p className="meta">{s.scope}</p>
      {recs.map((r, i) => {
        const href = safeHref(r.canonical_url);
        const ids = Object.entries(r.raw_meta?.identifiers ?? {});
        const fields = Object.entries(r.raw_meta?.fields ?? {});
        const unknown = fields.filter(([, v]) => v === null || v === undefined || v === "").map(([k]) => k);
        const disc: string[] = [];
        if (r.record_status !== "current") disc.push(`Record status is ${r.record_status}.`);
        if (["disputed", "unverified", "retracted", "corrected"].includes(r.evidence_state)) disc.push(`Evidence state: ${STATE_LABEL[r.evidence_state] ?? r.evidence_state}.`);
        for (const k of fieldKeys) if (differs(k)) disc.push(`${k} differs across the ${recs.length} candidates.`);
        return (
          <article key={r.id} className={`rs-card${focus?.id === r.id ? " focus" : ""}`}>
            <header className="rs-card-h">
              <span className="mono">RETURN {String(i + 1).padStart(2, "0")} / {String(recs.length).padStart(2, "0")}</span>
              <button type="button" className="it-rec-t" onClick={() => setFocus(r)}>{r.title}</button>
            </header>
            <dl className="rs-grid">
              <dt>Matched on</dt><dd>{r.matched_on ?? "query"}{r.external_id ? ` · ${r.external_id}` : ""}</dd>
              <dt>Source</dt><dd>{r.publisher}{r.synthetic ? " (fictional training record)" : ""}</dd>
              {ids.map(([k, v]) => <Fragment key={`id-${k}`}><dt>{k}</dt><dd className="mono">{fmtVal(v)}</dd></Fragment>)}
              {fields.map(([k, v]) => <Fragment key={`f-${k}`}><dt>{k}</dt><dd className={v === null || v === undefined || v === "" ? "faint mono" : differs(k) ? "warn-t" : ""}>{fmtVal(v)}</dd></Fragment>)}
              {!fields.length && <><dt>Summary</dt><dd>{r.excerpt ?? UNKNOWN}</dd></>}
              <dt>Published</dt><dd className="mono">{ts(r.published_at, tz)}</dd>
              <dt>Source updated</dt><dd className="mono">{ts(r.source_updated_at ?? null, tz)}</dd>
              <dt>Retrieved</dt><dd className="mono">{ts(r.first_retrieved_at ?? null, tz)}</dd>
              <dt>Reference</dt><dd>{href ? <a href={href} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} aria-hidden /> {href.replace(/^https:\/\//, "").slice(0, 80)}</a> : <span className="faint">No public link</span>} · <Link href={`/records/${encodeURIComponent(r.id)}`}>Full record</Link></dd>
            </dl>
            <div className="rs-foot">
              <div><strong>Discrepancies</strong> {disc.length ? <ul>{disc.map((d) => <li key={d}>{d}</li>)}</ul> : <span className="meta">None detected in the fields returned.</span>}</div>
              <div><strong>Unknown fields</strong> {unknown.length ? <span className="meta">{unknown.join(", ")} (not provided by the source)</span> : <span className="meta">None</span>}</div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
