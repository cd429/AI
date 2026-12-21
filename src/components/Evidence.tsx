"use client";
import Link from "next/link";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { fmtTime } from "./format";
import { StateBadge, TypeBadge } from "./ui";

export interface EvidenceRow {
  id: string;
  role: string;
  rationale?: string;
  title: string;
  publisher: string;
  source_type: string;
  source_id: string;
  excerpt: string | null;
  canonical_url: string | null;
  published_at: string | null;
  first_retrieved_at: string | null;
  occurred_start: string | null;
  occurred_precision: string;
  original_time_text?: string | null;
  location_type: string;
  location_label: string | null;
  evidence_state: string;
  record_status: string;
  syndication_group: string | null;
  current_version: number;
  synthetic: boolean;
  versions?: { version: number; title: string; retrievedAt: string; note: string | null }[] | null;
}
export interface EventDetail {
  event: { id: string; title: string; summary: string | null; state: string; event_type: string; occurred_start: string | null; occurred_end: string | null; occurred_precision: string; location_type: string; location_label: string | null; severity: string; synthetic: boolean; version: number; updated_at: string };
  evidence: EvidenceRow[];
  claims: { id: string; statement: string; kind: string; supports: string[]; conflicts: string[]; review: string; status: string }[];
  independentFamilies: string[];
}

const ROLE_LABEL: Record<string, string> = { supports: "Supports", disputes: "Disputes", corrects: "Corrects", context: "Context", duplicate: "Duplicate copy", mentions: "Mentions" };

export function safeHref(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname.endsWith(".invalid")) return null; // fictional fixture links open the local record view instead
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function EvidenceCard({ r, tz, refLabel, highlight }: { r: EvidenceRow; tz: string; refLabel?: string; highlight?: boolean }) {
  const [hist, setHist] = useState(false);
  const href = safeHref(r.canonical_url);
  return (
    <article className={`ev ${r.record_status === "retracted" ? "retracted" : ""}`} id={`ev-${r.id}`} style={highlight ? { borderColor: "var(--cyan)" } : undefined}>
      <div className="row" style={{ gap: 6 }}>
        {refLabel && <span className="cite" aria-label={`Reference ${refLabel}`}>{refLabel}</span>}
        <TypeBadge type={r.source_type} />
        {r.role && <span className="badge">{ROLE_LABEL[r.role] ?? r.role}</span>}
        {r.record_status !== "current" && <span className={`badge ${r.record_status === "retracted" ? "retracted" : "warn"}`}>{r.record_status === "superseded" ? "Superseded" : r.record_status === "retracted" ? "Retracted" : r.record_status}</span>}
        {r.syndication_group && <span className="badge" title="Copies of the same article count as one source group.">Syndicated</span>}
        {r.evidence_state === "unverified" && <StateBadge state="unverified" />}
      </div>
      <div className="ev-title">{r.title}</div>
      <div className="meta">
        {r.publisher} · published {fmtTime(r.published_at, tz)} · occurred {r.occurred_start ? fmtTime(r.occurred_start, tz, r.occurred_precision) : r.original_time_text ? `“${r.original_time_text}” (no exact time)` : "time unknown"}
      </div>
      <div className="meta">
        Location: {r.location_type === "unlocated" ? "not located" : `${r.location_label ?? r.location_type} (${r.location_type})`} · retrieved {fmtTime(r.first_retrieved_at, tz)} · v{r.current_version}
      </div>
      {r.excerpt && r.record_status !== "retracted" && <p className="ev-ex">{r.excerpt}</p>}
      {r.record_status === "retracted" && <p className="meta">Excerpt withheld: the publisher retracted this item.</p>}
      {r.rationale && <p className="meta" style={{ margin: 0 }}>Why linked: {r.rationale}</p>}
      <div className="row">
        <Link className="btn sm" href={`/records/${encodeURIComponent(r.id)}`}>Open record</Link>
        {href ? (
          <a className="btn sm ghost" href={href} target="_blank" rel="noopener noreferrer">Original <ExternalLink size={13} aria-hidden /></a>
        ) : r.synthetic ? (
          <span className="meta">Fictional source; the record view is the original.</span>
        ) : null}
        {r.versions && r.versions.length > 1 && (
          <button className="btn sm ghost" aria-expanded={hist} onClick={() => setHist((h) => !h)}>{hist ? "Hide" : "Show"} {r.versions.length} versions</button>
        )}
      </div>
      {hist && r.versions && (
        <ol className="meta" style={{ margin: 0, paddingLeft: 18 }}>
          {r.versions.map((v) => (
            <li key={v.version}>v{v.version} · {fmtTime(v.retrievedAt, tz)} · {v.title}{v.note ? ` — ${v.note}` : ""}</li>
          ))}
        </ol>
      )}
    </article>
  );
}

export function ClaimsList({ d, tz }: { d: EventDetail; tz: string }) {
  void tz;
  const refs = new Map(d.evidence.map((e, i) => [e.id, `S${i + 1}`]));
  const groups: [string, (c: EventDetail["claims"][number]) => boolean][] = [
    ["What is known", (c) => c.status === "current" && c.review === "supported" && !c.conflicts.length],
    ["Disputed or unconfirmed", (c) => c.status === "current" && (c.review !== "supported" || c.conflicts.length > 0)],
    ["Corrected or withdrawn", (c) => c.status !== "current"],
  ];
  return (
    <div className="stack">
      {groups.map(([h, f]) => {
        const cs = d.claims.filter(f);
        if (!cs.length) return null;
        return (
          <section key={h}>
            <h3>{h}</h3>
            {cs.map((c) => (
              <div className="claim" key={c.id}>
                <div>
                  {c.statement}{" "}
                  {c.supports.map((s) => refs.get(s) && <a key={s} className="cite" href={`#ev-${s}`}>{refs.get(s)}</a>)}
                  {c.conflicts.length > 0 && <span className="meta"> · conflicts with {c.conflicts.map((s) => refs.get(s) && <a key={s} className="cite" href={`#ev-${s}`}>{refs.get(s)}</a>)}</span>}
                </div>
                <div className="meta">{c.kind === "inference" ? "Inference" : c.kind === "corroborated" ? "Corroborated" : c.kind === "unknown" ? "Unknown" : "Reported"} · {c.review === "supported" ? "supported by cited sources" : c.review === "insufficient" ? "insufficient evidence" : "needs review"}</div>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
