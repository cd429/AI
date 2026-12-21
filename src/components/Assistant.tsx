"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { Send } from "lucide-react";
import { api } from "./api";
import { useApp } from "./AppContext";

export interface AnswerT {
  requestId: string;
  provider: { kind: string; model?: string };
  intent: string;
  shortAnswer: string;
  sections: { heading: string; claims: { id: string; statement: string; kind: string; evidence: { recordId: string; version: number }[]; conflicts: { recordId: string; version: number }[]; review: string }[] }[];
  limitations: string[];
  coverage: { searched: number; notSearched: number; failed: number; statement: string } | null;
  suggestions: { action: string; label: string; params: Record<string, unknown>; classification: string }[];
  assembly: string[];
  synthetic: boolean;
  scenarioTime: string | null;
}

export function AnswerView({ a, onAction }: { a: AnswerT; onAction?: (s: AnswerT["suggestions"][number]) => void }) {
  const refs = new Map<string, number>();
  const ref = (id: string) => {
    if (!refs.has(id)) refs.set(id, refs.size + 1);
    return refs.get(id)!;
  };
  return (
    <div className="stack" aria-live="polite">
      <p style={{ fontSize: "var(--fs-lead)", margin: 0 }}>{a.shortAnswer}</p>
      {a.sections.map((s) =>
        s.claims.length ? (
          <section key={s.heading}>
            <h3>{s.heading}</h3>
            {s.claims.map((c) => (
              <div key={c.id} className="claim">
                {c.statement}{" "}
                {c.evidence.map((e) => (
                  <Link key={e.recordId} className="cite" href={`/records/${encodeURIComponent(e.recordId)}?v=${e.version}`} title={`Source record, version ${e.version}`}>S{ref(e.recordId)}</Link>
                ))}
                {c.conflicts.length > 0 && (
                  <span className="meta">
                    {" "}· conflicts:{" "}
                    {c.conflicts.map((e) => (
                      <Link key={e.recordId} className="cite" href={`/records/${encodeURIComponent(e.recordId)}?v=${e.version}`}>S{ref(e.recordId)}</Link>
                    ))}
                  </span>
                )}
                <div className="meta">{c.kind} · {c.review === "supported" ? "supported" : c.review === "insufficient" ? "insufficient evidence" : "needs review"}</div>
              </div>
            ))}
          </section>
        ) : null,
      )}
      {a.coverage && <div className="notice info">{a.coverage.statement} Searched {a.coverage.searched}, not searched {a.coverage.notSearched}, failed {a.coverage.failed}.</div>}
      {a.limitations.length > 0 && (
        <details>
          <summary className="muted">Limitations ({a.limitations.length})</summary>
          <ul className="meta">{a.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
        </details>
      )}
      {a.suggestions.length > 0 && onAction && (
        <div className="row">
          {a.suggestions.map((s) => (
            <button key={s.label} className="btn sm" onClick={() => onAction(s)}>{s.label}</button>
          ))}
        </div>
      )}
      <p className="meta" style={{ margin: 0 }}>
        Assembled by {a.provider.kind === "local" ? `local model ${a.provider.model ?? ""}` : "deterministic search and templates"} from stored records. Citations are checked against stored versions.
      </p>
    </div>
  );
}

export function AssistantPanel({ eventIds, runId, examples, onAction }: { eventIds?: string[]; runId?: string | null; examples: string[]; onAction?: (s: AnswerT["suggestions"][number]) => void }) {
  const { caps } = useApp();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [a, setA] = useState<AnswerT | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const seq = useRef(0);
  const ask = async (question: string) => {
    if (!question.trim()) return;
    const my = ++seq.current;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<AnswerT>("/api/assistant/answers", { body: { question, ...(eventIds?.length ? { eventIds } : {}), ...(runId ? { runId } : {}) } });
      if (my === seq.current) setA(r);
    } catch (e) {
      if (my === seq.current) setErr((e as Error).message);
    } finally {
      if (my === seq.current) setBusy(false);
    }
  };
  return (
    <div className="stack" style={{ padding: 12 }}>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void ask(q); }}>
        <label htmlFor="ask" className="sr-only">Ask about the current selection</label>
        <input id="ask" className="input" style={{ flex: 1 }} placeholder="Ask about what's selected" value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} />
        <button className="btn primary icon" aria-label="Ask" disabled={busy}><Send size={16} /></button>
      </form>
      {!a && !busy && (
        <div className="stack" style={{ gap: 6 }}>
          <span className="meta">Try:</span>
          {examples.map((x) => (
            <button key={x} className="btn sm" style={{ justifyContent: "flex-start", whiteSpace: "normal", textAlign: "left", height: "auto", padding: "6px 10px" }} onClick={() => { setQ(x); void ask(x); }}>{x}</button>
          ))}
        </div>
      )}
      {busy && <p className="meta" role="status">Reading stored evidence…</p>}
      {err && <div className="notice err" role="alert">{err}</div>}
      {a && <AnswerView a={a} onAction={onAction} />}
      <p className="meta" style={{ margin: 0 }}>Model: {caps?.model.label ?? "…"}. Answers only use records in this workspace.</p>
    </div>
  );
}
