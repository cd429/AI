"use client";
import Link from "next/link";
import { useState } from "react";
import { useApi } from "@/components/hooks";
import { useApp } from "@/components/AppContext";
import { fmtTime } from "@/components/format";
import { safeHref } from "@/components/Evidence";
import { ErrorNote, Spinner, StateBadge, TypeBadge } from "@/components/ui";
import { NotebookPicker } from "@/components/NotebookPicker";
import { RecordGovernance } from "@/components/RecordGovernance";

interface Rec {
  record: Record<string, unknown> & { id: string; title: string; publisher: string; source_type: string; excerpt: string | null; canonical_url: string | null; published_at: string | null; source_updated_at: string | null; first_retrieved_at: string; last_seen_at: string; occurred_start: string | null; occurred_end: string | null; occurred_precision: string; original_time_text: string | null; location_type: string; location_label: string | null; evidence_state: string; record_status: string; syndication_group: string | null; current_version: number; synthetic: boolean; language: string; rights: Record<string, unknown> };
  versions: { version: number; title: string; excerpt: string | null; retrieved_at: string; change_note: string | null; content_hash: string }[];
  events: { id: string; title: string; role: string }[];
  redactions?: { field: string; reason: string; created_by: string; created_at: string }[];
  source: { name: string; publisherType?: string; docsUrl?: string; termsUrl?: string; rights: { excerpt: boolean; export: boolean; cache: boolean } } | null;
}

export function RecordPage({ id }: { id: string }) {
  const { tz } = useApp();
  const { data: d, error, loading, reload } = useApi<Rec>(`/api/records/${encodeURIComponent(id)}`);
  const [pick, setPick] = useState(false);
  if (loading && !d) return <div className="page"><Spinner label="Loading record" /></div>;
  if (error) return <div className="page"><ErrorNote error={error} onRetry={reload} /></div>;
  if (!d) return null;
  const r = d.record;
  const href = safeHref(r.canonical_url);
  return (
    <div className="page" style={{ maxWidth: 900 }}>
      <nav aria-label="Breadcrumb" className="meta" style={{ marginBottom: 8 }}><Link href="/dashboard">Dashboard</Link> / Source record</nav>
      <div className="row"><TypeBadge type={r.source_type} />{r.record_status !== "current" && <span className={`badge ${r.record_status === "retracted" ? "retracted" : "warn"}`}>{r.record_status}</span>}<StateBadge state={r.evidence_state} />{r.synthetic && <span className="badge training">Training • Fictional</span>}{Boolean(r.protected) && <span className="badge warn">Protected</span>}</div>
      <h1 style={{ marginTop: 10 }}>{r.title}</h1>
      <p className="muted">{r.publisher}{d.source ? ` · via ${d.source.name}` : ""}</p>
      {r.record_status === "retracted" ? <div className="notice err">The publisher retracted this item. Its text is withheld; the record stays for the history.</div> : r.excerpt ? <blockquote className="ev-ex" style={{ fontSize: 16, margin: "0 0 16px" }}>{r.excerpt}</blockquote> : <p className="meta">Metadata only: this source&apos;s rights do not permit storing an excerpt.</p>}
      <div className="row" style={{ marginBottom: 16 }}>
        {href ? <a className="btn primary" href={href} target="_blank" rel="noopener noreferrer">Open original source</a> : r.synthetic ? <span className="notice info">This is a fictional training source. This page is its original.</span> : <span className="meta">No safe link available.</span>}
        {r.record_status !== "retracted" && <button className="btn" onClick={() => setPick(true)}>Add to notebook</button>}
      </div>
      <table className="table">
        <tbody>
          <tr><th scope="row">Published</th><td>{fmtTime(r.published_at, tz)}</td></tr>
          <tr><th scope="row">Source updated</th><td>{fmtTime(r.source_updated_at, tz)}</td></tr>
          <tr><th scope="row">Occurred</th><td>{r.occurred_start ? fmtTime(r.occurred_start, tz, r.occurred_precision) : "Unknown"}{r.original_time_text ? ` · source says “${r.original_time_text}”` : ""}</td></tr>
          <tr><th scope="row">First retrieved</th><td>{fmtTime(r.first_retrieved_at, tz)}</td></tr>
          <tr><th scope="row">Location</th><td>{r.location_type === "unlocated" ? "Not located" : `${r.location_label ?? ""} (${r.location_type})`}</td></tr>
          <tr><th scope="row">Syndication</th><td>{r.syndication_group ? "Part of a syndicated group (copies count once)" : "—"}</td></tr>
          <tr><th scope="row">Language</th><td>{r.language}</td></tr>
          <tr><th scope="row">Record id</th><td className="mono">{r.id} · v{r.current_version}</td></tr>
          {d.source && <tr><th scope="row">Rights</th><td>Excerpt {d.source.rights.excerpt ? "allowed" : "not allowed"} · export {d.source.rights.export ? "allowed" : "not allowed"}</td></tr>}
        </tbody>
      </table>
      {d.events.length > 0 && (
        <section style={{ marginTop: 20 }}>
          <h2>Linked events</h2>
          <ul>{d.events.map((e) => <li key={e.id}><Link href={`/events/${encodeURIComponent(e.id)}`}>{e.title}</Link> <span className="meta">({e.role})</span></li>)}</ul>
        </section>
      )}
      <section style={{ marginTop: 20 }}>
        <h2>Version history ({d.versions.length})</h2>
        <ol className="stack" style={{ paddingLeft: 18 }}>
          {d.versions.map((v) => (
            <li key={v.version}>
              <strong>v{v.version}</strong> · retrieved {fmtTime(v.retrieved_at, tz)} {v.change_note && <span className="meta">— {v.change_note}</span>}
              <div className="meta">{v.title}</div>
              <div className="meta mono">sha256 {v.content_hash?.slice(0, 16)}…</div>
            </li>
          ))}
        </ol>
      </section>
      <RecordGovernance id={r.id} isProtected={!!r.protected} protectedReason={(r.protected_reason as string | null) ?? null} redactions={d.redactions ?? []} onChange={reload} />
      {pick && <NotebookPicker recordIds={[r.id]} onClose={() => setPick(false)} />}
    </div>
  );
}
