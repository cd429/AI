"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppContext";
import { api, idemKey } from "@/components/api";
import { safeHref } from "@/components/Evidence";
import { STATE_LABEL } from "@/components/format";
import type { Hit, Plan, Run } from "@/components/search/machine";
import { coverageKind } from "@/components/search/coverage-status";

/**
 * Records terminal: an original, keyboard-first query console. Every transaction prints a header, a plain verdict
 * (HIT / NO HIT IN CHECKED COVERAGE / NOT SEARCHED / REFUSED) and fielded return sheets with source links.
 * It searches only this workspace's approved sources; it is not, and does not connect to, any government system.
 */

type Rec = { id: string; title: string; publisher: string; source_type: string; source_id: string; published_at: string | null; occurred_start: string | null; occurred_precision: string; location_label: string | null; evidence_state: string; record_status: string; canonical_url: string | null; excerpt: string | null; synthetic: boolean; matched_on?: string; external_id?: string };
type Txn = {
  n: number;
  at: string;
  input: string;
  kind: "search" | "lookup" | "help" | "clear";
  status: "running" | "hit" | "nohit" | "notsearched" | "refused" | "error" | "info";
  verdict: string;
  detail?: string;
  runId?: string;
  coverage?: { checked: string[]; failed: string[]; notChecked: number };
  rows: Rec[];
};

const HELP = [
  "Type a public topic, event or question and press Enter.  e.g.  coastal flood advisory last 24 hours",
  "  type:official | type:publisher | type:community   limit to a source type",
  "  \"exact phrase\"   -exclude   source:<id>",
  "REF <reference>   exact lookup of a stored record id, source reference number or exact title (this workspace only)",
  "BOARD             open the last result set as an investigation board",
  "CLEAR             clear the screen      HELP   this text",
  "Keys: Enter run · ↑/↓ history · Esc clear line · click a sheet to expand",
  "Not supported, by design: looking up, locating, profiling or following a person.",
];

function stamp(tz: string, d = new Date()) {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZoneName: "short" }).format(d);
}
function t(iso: string | null, tz: string, precision = "exact") {
  if (!iso) return "UNKNOWN";
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  if (precision === "date" || precision === "date-only" || precision === "day") return `${date} (DATE ONLY)`;
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false, timeZoneName: "short" }).format(d);
  return `${date} ${time}${precision === "approximate" ? " (APPROX)" : ""}`;
}

export function Terminal() {
  const { tz, caps } = useApp();
  const router = useRouter();
  const [log, setLog] = useState<Txn[]>([]);
  const [line, setLine] = useState("");
  const [hist, setHist] = useState<string[]>([]);
  const [hi, setHi] = useState(-1);
  const [open, setOpen] = useState<string | null>(null);
  const counter = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const live = !caps?.synthetic;

  useEffect(() => {
    screen.current?.scrollTo({ top: screen.current.scrollHeight });
  }, [log]);
  useEffect(() => input.current?.focus(), []);

  const push = (x: Omit<Txn, "n" | "at">) => {
    const n = ++counter.current;
    setLog((l) => [...l.slice(-40), { ...x, n, at: stamp(tz) }]);
    return n;
  };
  const patch = (n: number, p: Partial<Txn>) => setLog((l) => l.map((x) => (x.n === n ? { ...x, ...p } : x)));

  const runSearch = async (text: string) => {
    const n = push({ input: text, kind: "search", status: "running", verdict: "QUERY ACCEPTED · CHECKING SOURCES…", rows: [] });
    try {
      const p = await api<{ plan: Plan; sources: { eligible: boolean }[] }>("/api/search/plan", { body: { text } });
      if (p.plan.intent === "restricted") return patch(n, { status: "refused", verdict: "REFUSED", detail: "NEXAVRYN does not look up, locate, profile or follow a person. Search a public event, place or official statement instead." });
      if (p.plan.clarification) return patch(n, { status: "info", verdict: "NEEDS SCOPE", detail: p.plan.clarification });
      if (!p.sources.some((s) => s.eligible)) return patch(n, { status: "notsearched", verdict: "NOT SEARCHED · NO CONNECTED SOURCE CAN ANSWER", detail: "Nothing was checked, so this is not a no-hit. Connect sources on the Sources page." });
      let run = await api<Run>("/api/search/runs", { body: { plan: p.plan, idempotencyKey: idemKey("term") } });
      patch(n, { runId: run.id });
      for (let i = 0; i < 20 && (run.status === "running" || run.status === "queued"); i++) {
        await new Promise((r) => setTimeout(r, Math.min(1200 + i * 300, 4000)));
        run = await api<Run>(`/api/search/runs/${run.id}`);
      }
      const res = await api<{ items: Hit[] }>(`/api/search/runs/${run.id}/results?limit=25&sort=relevance`);
      const checked = run.coverage.filter((c) => coverageKind(c.status) === "checked").map((c) => c.name.replace(/\s*\(.*\)$/, ""));
      const failed = run.coverage.filter((c) => coverageKind(c.status) === "failed").map((c) => `${c.name.replace(/\s*\(.*\)$/, "")} (${c.status})`);
      const notChecked = run.coverage.filter((c) => coverageKind(c.status) === "not-checked").length;
      const coverage = { checked, failed, notChecked };
      if (!checked.length) return patch(n, { status: "notsearched", verdict: "NOT SEARCHED · EVERY SOURCE FAILED OR WAS UNAVAILABLE", coverage, rows: [] });
      if (!run.counts.hits) return patch(n, { status: "nohit", verdict: `NO HIT IN CHECKED COVERAGE (${checked.length} SOURCES)`, detail: "Absence here is not proof that nothing happened.", coverage, rows: [] });
      patch(n, { status: "hit", verdict: `HIT · ${run.counts.hits} RECORD${run.counts.hits === 1 ? "" : "S"} · ${run.counts.groups} SOURCE GROUP${run.counts.groups === 1 ? "" : "S"} · ${run.counts.official} OFFICIAL`, coverage, rows: res.items as unknown as Rec[] });
    } catch (e) {
      patch(n, { status: "error", verdict: "ERROR", detail: (e as Error).message });
    }
  };

  const runLookup = async (ref: string) => {
    const n = push({ input: `REF ${ref}`, kind: "lookup", status: "running", verdict: "LOOKING UP STORED RECORDS…", rows: [] });
    try {
      const r = await api<{ candidates: Rec[] }>(`/api/records/lookup?ref=${encodeURIComponent(ref)}`);
      if (!r.candidates.length) return patch(n, { status: "nohit", verdict: "NO MATCHING STORED RECORD", detail: "Checked: stored records in this workspace (exact id, source reference or exact title). Nothing outside was searched." });
      patch(n, { status: "hit", verdict: r.candidates.length === 1 ? "1 CANDIDATE RECORD" : `${r.candidates.length} CANDIDATE RECORDS · REVIEW BEFORE RELYING ON ANY`, rows: r.candidates });
    } catch (e) {
      patch(n, { status: "error", verdict: "ERROR", detail: (e as Error).message });
    }
  };

  const submit = async () => {
    const text = line.trim();
    if (!text) return;
    setHist((h) => [text, ...h.filter((x) => x !== text)].slice(0, 30));
    setHi(-1);
    setLine("");
    const up = text.toUpperCase();
    if (up === "CLEAR" || up === "CLS") return setLog([]);
    if (up === "HELP" || up === "?") return void push({ input: text, kind: "help", status: "info", verdict: "COMMANDS", rows: [], detail: HELP.join("\n") });
    if (up === "BOARD") {
      const last = [...log].reverse().find((x) => x.runId && x.status === "hit");
      if (!last?.runId) return void push({ input: text, kind: "help", status: "info", verdict: "NO RESULT SET TO OPEN", rows: [] });
      const b = await api<{ board: { id: string } }>("/api/boards", { body: { runId: last.runId } });
      return router.push(`/board/${b.board.id}`);
    }
    if (up.startsWith("REF ")) return runLookup(text.slice(4).trim());
    return runSearch(text);
  };

  return (
    <div className="term">
      <div className="term-bar">
        <span className="term-brand">NEXAVRYN · RECORDS TERMINAL</span>
        <span className={`term-mode ${live ? "live" : "train"}`}>{live ? "PUBLIC RESEARCH · LIVE SOURCES" : "TRAINING · FICTIONAL DATA"}</span>
        <span className="spacer" />
        <span className="term-note">Public sources only · not a law-enforcement or government system</span>
        <Link className="btn sm" href="/sources">Sources</Link>
      </div>
      <div className="term-screen" ref={screen} role="log" aria-live="polite" aria-label="Transaction log" onClick={() => input.current?.focus()}>
        {!log.length && (
          <pre className="term-help">{`READY. ${live ? "Live public sources" : "Fictional Harbor County training data"}.\nType HELP for commands.\n\nExamples:\n  ${live ? "earthquake last 24 hours\n  coastal flood warning type:official\n  travel advisory Haiti" : "What changed in Harbor County in the last 24 hours?\n  REF HCTO-CLOSURE-0457\n  seawall road type:official"}`}</pre>
        )}
        {log.map((x) => (
          <section key={x.n} className={`txn s-${x.status}`} aria-label={`Transaction ${x.n}`}>
            <div className="txn-head">
              <span>TXN {String(x.n).padStart(4, "0")}</span>
              <span>{x.at}</span>
              <span className="txn-in">&gt; {x.input}</span>
            </div>
            <div className="txn-verdict" role={x.status === "refused" || x.status === "error" ? "alert" : undefined}>
              {x.status === "running" && <span className="blink" aria-hidden>▌</span>}
              {x.verdict}
            </div>
            {x.detail && <pre className="txn-detail">{x.detail}</pre>}
            {x.coverage && (
              <div className="txn-cov">
                CHECKED: {x.coverage.checked.join(", ") || "none"}
                {x.coverage.failed.length > 0 && <><br />ATTEMPTED, FAILED: {x.coverage.failed.join(", ")}</>}
                <br />NOT CHECKED: {x.coverage.notChecked} (see Sources)
              </div>
            )}
            {x.rows.map((r, i) => {
              const key = `${x.n}:${r.id}`;
              const href = safeHref(r.canonical_url);
              const st = r.record_status !== "current" ? r.record_status.toUpperCase() : (STATE_LABEL[r.evidence_state] ?? r.evidence_state).toUpperCase();
              return (
                <article key={key} className={`sheet${open === key ? " open" : ""}`}>
                  <button className="sheet-head" onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key}>
                    <span className="sheet-n">{String(i + 1).padStart(2, "0")}</span>
                    <span className="sheet-t">{r.title}</span>
                    <span className={`sheet-st st-${r.source_type}`}>{r.source_type.toUpperCase()}</span>
                  </button>
                  <dl className="sheet-f">
                    <dt>SRC</dt><dd>{r.publisher}{r.synthetic && !/fictional/i.test(r.publisher) ? " (FICTIONAL)" : ""}</dd>
                    <dt>PUB</dt><dd>{t(r.published_at, tz)}</dd>
                    <dt>OCC</dt><dd>{r.occurred_start ? t(r.occurred_start, tz, r.occurred_precision) : "NOT STATED"}</dd>
                    <dt>LOC</dt><dd>{r.location_label ?? "UNLOCATED"}</dd>
                    <dt>STATE</dt><dd>{st}</dd>
                    {r.matched_on && (<><dt>MATCH</dt><dd>{r.matched_on.toUpperCase()}{r.external_id ? ` · ${r.external_id}` : ""}</dd></>)}
                    {open === key && (
                      <>
                        <dt>REF</dt><dd>{r.id}</dd>
                        <dt>TEXT</dt><dd>{r.excerpt ?? "LINK ONLY (SOURCE RIGHTS)"}</dd>
                      </>
                    )}
                    <dt>LINK</dt><dd>{href ? <a href={href} target="_blank" rel="noopener noreferrer">{href.replace(/^https:\/\//, "").slice(0, 80)}</a> : "NONE"}</dd>
                  </dl>
                </article>
              );
            })}
            {x.runId && x.status === "hit" && (
              <div className="txn-actions">
                <button className="btn sm" onClick={async () => { const b = await api<{ board: { id: string } }>("/api/boards", { body: { runId: x.runId } }); router.push(`/board/${b.board.id}`); }}>Open as board</button>
                <Link className="btn sm ghost" href="/command">Map</Link>
              </div>
            )}
          </section>
        ))}
      </div>
      <form className="term-input" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label htmlFor="term-line" className="term-prompt">QRY&gt;</label>
        <input
          id="term-line"
          ref={input}
          value={line}
          onChange={(e) => setLine(e.target.value)}
          maxLength={300}
          autoComplete="off"
          spellCheck={false}
          aria-label="Terminal query. Type HELP for commands."
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") { e.preventDefault(); const k = Math.min(hi + 1, hist.length - 1); if (k >= 0) { setHi(k); setLine(hist[k]!); } }
            if (e.key === "ArrowDown") { e.preventDefault(); const k = hi - 1; setHi(Math.max(k, -1)); setLine(k >= 0 ? hist[k]! : ""); }
            if (e.key === "Escape") setLine("");
          }}
        />
        <button className="btn primary sm" disabled={!line.trim()}>Run</button>
      </form>
    </div>
  );
}
