"use client";
import Link from "next/link";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import type { Hit } from "./machine";
import { whyText } from "./machine";
import { fmtTime } from "../format";
import { StateBadge, TypeBadge } from "../ui";
import { api } from "../api";
import { useApp } from "../AppContext";

/** Results grouped by syndication group so copies of one article show as one story. */
export function Results({ hits, selected, onToggle }: { hits: Hit[]; selected: Set<string>; onToggle: (id: string) => void }) {
  const { tz, toast } = useApp();
  const groups = new Map<string, Hit[]>();
  for (const h of hits) {
    const k = h.group_key || h.id;
    groups.set(k, [...(groups.get(k) ?? []), h]);
  }
  const fb = async (id: string, useful: boolean) => {
    try {
      await api("/api/feedback", { body: { recordId: id, useful } });
      toast(useful ? "Marked useful. Ranking for this workspace will favor similar matches." : "Marked not useful.");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  return (
    <ol className="list" aria-label="Search results">
      {[...groups.values()].map((g) => {
        const h = g[0]!;
        return (
          <li key={h.id} className="item" style={{ cursor: "default" }}>
            <div className="row" style={{ gap: 6 }}>
              <input type="checkbox" aria-label={`Select ${h.title}`} checked={selected.has(h.id)} onChange={() => onToggle(h.id)} disabled={h.record_status === "retracted"} style={{ width: 16, height: 16, accentColor: "var(--cyan)" }} />
              <TypeBadge type={h.source_type} />
              {h.record_status !== "current" && <span className={`badge ${h.record_status === "retracted" ? "retracted" : "warn"}`}>{h.record_status}</span>}
              {h.evidence_state === "unverified" && <StateBadge state="unverified" />}
              {g.length > 1 && <span className="badge" title="Syndicated copies of one article count as one source group">{g.length} copies · counted once</span>}
              <span className="meta">{h.location_type === "unlocated" ? "not located" : h.location_type}</span>
            </div>
            <Link href={`/records/${encodeURIComponent(h.id)}`} className="item-title" style={{ color: "var(--text)", textDecoration: "none" }}>{h.title}</Link>
            <span className="meta">
              {g.map((x) => x.publisher).join(", ")} · published {fmtTime(h.published_at, tz)}
              {h.occurred_start ? ` · occurred ${fmtTime(h.occurred_start, tz, h.occurred_precision)}` : ""}
            </span>
            {h.excerpt && h.record_status !== "retracted" && <span className="muted" style={{ fontSize: 14 }}>{h.excerpt.slice(0, 260)}{h.excerpt.length > 260 ? "…" : ""}</span>}
            <span className="meta">Why it matched: {whyText(h.why) || "text match"}</span>
            <div className="row">
              {h.events?.[0] && <Link className="btn sm" href={`/events/${encodeURIComponent(h.events[0].eventId)}`}>Open event</Link>}
              <button className="btn sm ghost" onClick={() => fb(h.id, true)} aria-label={`Useful: ${h.title}`}><ThumbsUp size={14} /></button>
              <button className="btn sm ghost" onClick={() => fb(h.id, false)} aria-label={`Not useful: ${h.title}`}><ThumbsDown size={14} /></button>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
