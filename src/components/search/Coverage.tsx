"use client";
import Link from "next/link";
import type { Run } from "./machine";
import { fmtShort } from "../format";
import { coverageKind, coverageSummary } from "./coverage-status";

export function Coverage({ run, tz, compact }: { run: Run; tz: string; compact?: boolean }) {
  const checked = run.coverage.filter((c) => coverageKind(c.status) === "checked" || coverageKind(c.status) === "running");
  const failed = run.coverage.filter((c) => coverageKind(c.status) === "failed");
  const other = run.coverage.filter((c) => coverageKind(c.status) === "not-checked");
  const n = coverageSummary(run.coverage);
  return (
    <section className="card flat stack" aria-labelledby="cov-h" style={{ gap: 8 }}>
      <h3 id="cov-h" style={{ margin: 0 }}>Coverage</h3>
      <p className="meta" style={{ margin: 0 }} role="status">
        {n.checked} source{n.checked === 1 ? "" : "s"} checked{n.running ? ` · ${n.running} still running` : ""}{n.failed ? ` · ${n.failed} attempted and failed` : ""} · {n["not-checked"]} not checked
      </p>
      {n.checked + n.running === 0 && (
        <div className="notice warn" style={{ margin: 0 }}>
          <strong>No sources were checked.</strong> Nothing was searched, so “no results” means nothing here. <Link href="/sources">Connect sources</Link> or search a notebook.
        </div>
      )}
      <p className="notice info" style={{ margin: 0 }}>{run.statement}</p>
      {checked.length > 0 && (
        <table className="table">
          <caption className="sr-only">Sources checked for this run</caption>
          <thead>
            <tr><th scope="col">Source</th><th scope="col">Status</th><th scope="col">Matched</th><th scope="col">Checked</th></tr>
          </thead>
          <tbody>
            {checked.map((c) => (
              <tr key={c.source_id}>
                <td>{c.name}{!compact && <div className="meta">{c.rights}{c.scope_note ? ` · ${c.scope_note}` : ""}</div>}</td>
                <td><span className={`badge ${c.status.includes("stale") || c.status.includes("cached") ? "warn" : coverageKind(c.status) === "running" ? "" : "ok"}`}>{c.status === "querying" ? "running" : c.accepted === 0 ? "checked · 0 matches" : "checked"}</span>{c.reason && !compact && <div className="meta">{c.reason}</div>}</td>
                <td className="mono">{c.accepted}</td>
                <td className="meta">{fmtShort(c.checked_at, tz)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {failed.length > 0 && (
        <div className="stack" style={{ gap: 4 }}>
          <div className="meta"><strong>Attempted, failed</strong> (not counted as searched)</div>
          <ul className="meta" style={{ margin: 0 }}>{failed.map((c) => <li key={c.source_id}><span className="badge error">{c.status}</span> {c.name}{c.reason ? `: ${c.reason}` : ""}</li>)}</ul>
        </div>
      )}
      {other.length > 0 && (
        <details>
          <summary className="muted">Not checked ({other.length})</summary>
          <ul className="meta">{other.map((c) => <li key={c.source_id}>{c.name}: {c.status}{c.reason ? ` (${c.reason})` : ""}</li>)}</ul>
          <Link className="meta" href="/sources">Manage sources</Link>
        </details>
      )}
    </section>
  );
}
