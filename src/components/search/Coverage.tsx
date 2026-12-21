"use client";
import type { Run } from "./machine";
import { fmtShort } from "../format";

export function Coverage({ run, tz }: { run: Run; tz: string }) {
  const searched = run.coverage.filter((c) => !["not-searched", "disabled", "not-configured", "needs-approval", "unsupported", "unavailable", "not searched"].includes(c.status));
  const other = run.coverage.filter((c) => !searched.includes(c));
  return (
    <section className="card flat stack" aria-labelledby="cov-h" style={{ gap: 8 }}>
      <h3 id="cov-h" style={{ margin: 0 }}>Coverage</h3>
      <p className="notice info" style={{ margin: 0 }}>{run.statement}</p>
      <table className="table">
        <caption className="sr-only">Sources searched for this run</caption>
        <thead>
          <tr><th scope="col">Source</th><th scope="col">Status</th><th scope="col">Returned</th><th scope="col">Checked</th></tr>
        </thead>
        <tbody>
          {searched.map((c) => (
            <tr key={c.source_id}>
              <td>{c.name}<div className="meta">{c.rights}{c.scope_note ? ` · ${c.scope_note}` : ""}</div></td>
              <td><span className={`badge ${c.status === "error" || c.status === "failed" ? "error" : c.status.includes("cached") || c.status.includes("stale") ? "warn" : "ok"}`}>{c.status}</span>{c.reason && <div className="meta">{c.reason}</div>}</td>
              <td className="mono">{c.returned}</td>
              <td className="meta">{fmtShort(c.checked_at, tz)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {other.length > 0 && (
        <details>
          <summary className="muted">Not searched ({other.length})</summary>
          <ul className="meta">{other.map((c) => <li key={c.source_id}>{c.name}: {c.status}{c.reason ? ` — ${c.reason}` : ""}</li>)}</ul>
        </details>
      )}
    </section>
  );
}
