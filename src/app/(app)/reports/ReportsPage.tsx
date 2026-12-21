"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { useApi } from "@/components/hooks";
import { useApp } from "@/components/AppContext";
import { api } from "@/components/api";
import { fmtTime } from "@/components/format";
import { ErrorNote, Spinner } from "@/components/ui";

type RL = { id: string; title: string; kind: string; status: string; current_version: number; updated_at: string };
type Content = {
  header: { title: string; generatedAt: string; label: string; timezone: string; synthetic: boolean; scenarioTime: string | null; mode: string };
  scope: { question: string | null; since: string | null; until: string | null; region: string | null; filters: string[]; searched: { source: string; status: string; returned: number }[]; notSearched: { source: string; reason: string }[] };
  executiveSummary: { text: string; refs: string[] }[];
  findings: { heading: string; items: { statement: string; kind: string; review: string; refs: string[]; conflicts: string[] }[] }[];
  chronology: { at: string | null; precision: string; text: string; refs: string[] }[];
  evidence: { ref: string; recordId: string | null; version: number | null; title: string; publisher: string; url: string | null; published: string | null; status: string; excerpt: string | null; excerptPolicy: string; changedSincePrevious?: boolean }[];
  notes: { label: string; body: string; refs: string[] }[];
  gaps: string[];
  methodology: string[];
  tasks: string[];
  review: { status: string; note: string | null; reviewedAt: string | null };
};
type RD = { report: { id: string; title: string; status: string; current_version: number; kind: string }; version: { version: number; content: Content; snapshot_at: string; review_note: string | null }; versions: { version: number; created_at: string; review_note: string | null }[]; exports: { format: string; version: number; sha256: string; created_at: string }[] };

const CHECKS = ["Every finding cites at least one source, or is marked insufficient", "Disputed and unverified items are labeled as such", "Time zones and time precision are correct", "Nothing here identifies or profiles a private person"];

export function ReportsPage() {
  const { tz, toast, caps } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const list = useApi<{ reports: RL[] }>("/api/reports");
  const [openId, setOpenId] = useState<string | null>(params.get("open"));
  const [ver, setVer] = useState<number | null>(null);
  const [d, setD] = useState<RD | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [checks, setChecks] = useState<boolean[]>(CHECKS.map(() => false));
  const [note, setNote] = useState("");
  const [edit, setEdit] = useState<{ summary: string; gaps: string } | null>(null);
  const [creating, setCreating] = useState(params.get("new") === "1");

  const load = useCallback(async () => {
    if (!openId) return setD(null);
    try {
      setD(await api<RD>(`/api/reports/${openId}${ver ? `?version=${ver}` : ""}`));
      setErr(null);
    } catch (e) {
      setErr(e);
    }
  }, [openId, ver]);
  useEffect(() => { void load(); }, [load]);
  const rows = list.data?.reports ?? [];

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try { await fn(); toast(msg); await load(); await list.reload(); } catch (e) { toast((e as Error).message, "error"); }
  };
  const c = d?.version.content;
  return (
    <div className="page" style={{ maxWidth: 1320 }}>
      <div className="page-head">
        <div><h1>Reports</h1><p>Drafts are built from stored evidence. Every version is kept; exports carry a SHA-256 hash.</p></div>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setCreating(true)}>New report</button>
      </div>
      {creating && (
        <div className="card stack" style={{ marginBottom: 16 }}>
          <h2 style={{ margin: 0 }}>New report</h2>
          <p className="muted" style={{ margin: 0 }}>Start from the latest search, a notebook, or an event page (Draft report button). A digest of the latest search:</p>
          <div className="row">
            <button className="btn primary" onClick={async () => {
              const runId = sessionStorage.getItem("meridian.lastRun");
              try {
                const r = await api<{ id: string }>("/api/reports", { body: runId ? { kind: "digest", runId } : { kind: "digest" } });
                setCreating(false); setOpenId(r.id); router.replace(`/reports?open=${r.id}`); await list.reload();
              } catch (e) { toast((e as Error).message, "error"); }
            }}>Digest of latest search</button>
            <button className="btn" onClick={() => router.push("/notebooks")}>From a notebook</button>
            <button className="btn ghost" onClick={() => setCreating(false)}>Cancel</button>
          </div>
        </div>
      )}
      <div className="grid2" style={{ gridTemplateColumns: "300px minmax(0, 1fr)", alignItems: "start" }}>
        <aside className="card" style={{ padding: 0 }} aria-label="Report list">
          {list.loading && !list.data && <div style={{ padding: 12 }}><Spinner /></div>}
          {!list.loading && !rows.length && <div className="empty">No reports yet.</div>}
          <ul className="list">
            {rows.map((r) => (
              <li key={r.id}>
                <button className="item" aria-current={r.id === openId ? "true" : undefined} onClick={() => { setOpenId(r.id); setVer(null); router.replace(`/reports?open=${r.id}`); }}>
                  <span className="item-title">{r.title}</span>
                  <span className="meta">{r.status} · v{r.current_version} · {fmtTime(r.updated_at, tz)}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
        <section aria-label="Report preview">
          {!openId && <div className="card empty">Choose a report, or create one.</div>}
          {Boolean(err) && <ErrorNote error={err} onRetry={load} />}
          {openId && !d && !err && <Spinner label="Loading report" />}
          {d && c && (
            <div className="stack">
              <div className="card stack" style={{ gap: 8 }}>
                <div className="row">
                  <span className={`badge ${d.report.status === "reviewed-by-owner" ? "ok" : "warn"}`}>{d.report.status}</span>
                  {c.header.synthetic && <span className="badge training">{c.header.label}</span>}
                  <label className="row meta">Version
                    <select className="select" style={{ width: "auto", minHeight: 30 }} value={d.version.version} onChange={(e) => setVer(Number(e.target.value))}>
                      {d.versions.map((v) => <option key={v.version} value={v.version}>v{v.version} · {fmtTime(v.created_at, tz)}</option>)}
                    </select>
                  </label>
                  <span className="spacer" />
                  <button className="btn sm" onClick={() => act(() => api(`/api/reports/${d.report.id}/regenerate`, { body: {} }), "Regenerated as a new version.")}>Regenerate</button>
                  <button className="btn sm" onClick={() => setEdit({ summary: c.executiveSummary.map((s) => `${s.text}${s.refs.length ? ` [${s.refs.join(",")}]` : ""}`).join("\n"), gaps: c.gaps.join("\n") })}>Edit</button>
                  <button className="btn sm danger" onClick={() => act(async () => { await api(`/api/reports/${d.report.id}`, { method: "DELETE" }); setOpenId(null); }, "Report deleted.")}>Delete</button>
                </div>
                <div className="row">
                  <span className="meta">Export:</span>
                  {(["pdf", "md", "html", "csv", "json"] as const).map((f) => (
                    <a key={f} className="btn sm" href={`/api/reports/${d.report.id}/export?format=${f}&version=${d.version.version}`} download onClick={() => setTimeout(() => void load(), 1500)}><Download size={13} aria-hidden /> {f.toUpperCase()}</a>
                  ))}
                  <span className="meta">Downloads to this device only. Nothing is sent anywhere.</span>
                </div>
              </div>

              {edit && (
                <form className="card stack" onSubmit={async (e) => {
                  e.preventDefault();
                  const lines = edit.summary.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.match(/\[([^\]]+)\]\s*$/); return { text: l.replace(/\s*\[[^\]]+\]\s*$/, ""), refs: m ? m[1]!.split(",").map((x) => x.trim()).filter(Boolean) : [] }; });
                  await act(() => api(`/api/reports/${d.report.id}`, { method: "PATCH", body: { expectedVersion: d.report.current_version, executiveSummary: lines, gaps: edit.gaps.split("\n").map((x) => x.trim()).filter(Boolean) } }), "Saved as a new version.");
                  setEdit(null); setVer(null);
                }}>
                  <h2 style={{ margin: 0 }}>Edit draft</h2>
                  <label className="field">Executive summary, one line each. End a line with [E1,E2] to cite evidence rows.<textarea className="textarea" style={{ minHeight: 140 }} value={edit.summary} onChange={(e) => setEdit({ ...edit, summary: e.target.value })} /></label>
                  <label className="field">Gaps, one per line<textarea className="textarea" value={edit.gaps} onChange={(e) => setEdit({ ...edit, gaps: e.target.value })} /></label>
                  <div className="row"><button className="btn primary">Save new version</button><button type="button" className="btn ghost" onClick={() => setEdit(null)}>Cancel</button></div>
                </form>
              )}

              <article className="card stack" aria-labelledby="rep-title">
                <h2 id="rep-title" style={{ fontSize: "1.35rem" }}>{c.header.title}</h2>
                <p className="meta" style={{ margin: 0 }}>Generated {fmtTime(c.header.generatedAt, tz)} · snapshot {fmtTime(d.version.snapshot_at, tz)} · times in {c.header.timezone}{c.header.scenarioTime ? ` · scenario clock ${fmtTime(c.header.scenarioTime, tz)}` : ""}</p>
                <section><h3>Scope and coverage</h3>
                  <p className="muted" style={{ margin: 0 }}>{c.scope.question ?? "Selected items"}{c.scope.since ? ` · ${fmtTime(c.scope.since, tz)} to ${fmtTime(c.scope.until, tz)}` : ""}{c.scope.region ? ` · ${c.scope.region}` : ""}</p>
                  {c.scope.searched.length > 0 && <p className="meta" style={{ margin: 0 }}>Searched: {c.scope.searched.map((s) => `${s.source} (${s.status}, ${s.returned})`).join("; ")}</p>}
                  {c.scope.notSearched.length > 0 && <p className="meta" style={{ margin: 0 }}>Not searched: {c.scope.notSearched.map((s) => s.source).join(", ")}</p>}
                  <p className="meta" style={{ margin: 0 }}>This search cannot establish absence outside the listed coverage.</p>
                </section>
                <section><h3>Executive summary</h3>{c.executiveSummary.length ? <ul>{c.executiveSummary.map((s, i) => <li key={i}>{s.text} {s.refs.map((r) => <a key={r} className="cite" href={`#ref-${r}`}>{r}</a>)}</li>)}</ul> : <p className="meta">No supported summary lines.</p>}</section>
                {c.findings.map((f) => (
                  <section key={f.heading}><h3>{f.heading}</h3><ul>{f.items.map((it, i) => <li key={i}>{it.statement} {it.refs.map((r) => <a key={r} className="cite" href={`#ref-${r}`}>{r}</a>)}{it.conflicts.length > 0 && <span className="meta"> · conflicts {it.conflicts.join(", ")}</span>} <span className="meta">({it.kind}, {it.review})</span></li>)}</ul></section>
                ))}
                {c.chronology.length > 0 && <section><h3>Chronology</h3><ol>{c.chronology.map((x, i) => <li key={i}><span className="mono meta">{x.at ? fmtTime(x.at, tz, x.precision) : "time unknown"}</span> {x.text} {x.refs.map((r) => <a key={r} className="cite" href={`#ref-${r}`}>{r}</a>)}</li>)}</ol></section>}
                {c.notes.length > 0 && <section><h3>Analyst notes</h3><ul>{c.notes.map((n, i) => <li key={i}><span className="badge">{n.label}</span> {n.body}</li>)}</ul></section>}
                <section><h3>Gaps</h3>{c.gaps.length ? <ul>{c.gaps.map((g, i) => <li key={i}>{g}</li>)}</ul> : <p className="meta">None recorded.</p>}</section>
                <section><h3>Evidence</h3>
                  <div style={{ overflowX: "auto" }}>
                    <table className="table">
                      <thead><tr><th>Ref</th><th>Source</th><th>Published</th><th>Status</th><th>Excerpt</th></tr></thead>
                      <tbody>{c.evidence.map((e) => <tr key={e.ref} id={`ref-${e.ref}`}><td className="mono">{e.ref}</td><td>{e.title}<div className="meta">{e.publisher}{e.version ? ` · v${e.version}` : ""}{e.changedSincePrevious ? " · changed since previous version" : ""}</div></td><td className="meta">{fmtTime(e.published, tz)}</td><td><span className="badge">{e.status}</span></td><td className="meta">{e.excerpt ?? e.excerptPolicy}</td></tr>)}</tbody>
                    </table>
                  </div>
                </section>
                <section><h3>Method</h3><ul className="meta">{c.methodology.map((m, i) => <li key={i}>{m}</li>)}</ul></section>
                <p className="meta">Not an official agency document, legal finding or certified evidence.</p>
              </article>

              <form className="card stack" onSubmit={(e) => { e.preventDefault(); void act(() => api(`/api/reports/${d.report.id}/review`, { body: { note, checklist: checks } }), "Marked reviewed by owner."); }} aria-labelledby="rev-h">
                <h2 id="rev-h" style={{ margin: 0 }}>Owner review</h2>
                {d.report.status === "reviewed-by-owner" && <div className="notice info">Reviewed{c.review.reviewedAt ? ` ${fmtTime(c.review.reviewedAt, tz)}` : ""}. {c.review.note}</div>}
                {CHECKS.map((label, i) => <label key={label} className="check"><input type="checkbox" checked={checks[i]} onChange={(e) => setChecks(checks.map((x, j) => (j === i ? e.target.checked : x)))} /> {label}</label>)}
                <label className="field">Review note<input className="input" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></label>
                <button className="btn primary" style={{ width: "fit-content" }} disabled={checks.some((x) => !x)}>Mark reviewed</button>
              </form>
              {d.exports.length > 0 && (
                <details className="card"><summary>Export log ({d.exports.length})</summary><table className="table"><tbody>{d.exports.map((x, i) => <tr key={i}><td>{x.format.toUpperCase()} v{x.version}</td><td className="meta">{fmtTime(x.created_at, tz)}</td><td className="mono meta">{x.sha256.slice(0, 20)}…</td></tr>)}</tbody></table></details>
              )}
              {caps?.synthetic && <p className="meta">Every export from Training mode is labeled “Training • Fictional”.</p>}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
