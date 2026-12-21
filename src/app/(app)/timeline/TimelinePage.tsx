"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useApi } from "@/components/hooks";
import { useApp } from "@/components/AppContext";
import { fmtShort, fmtTime } from "@/components/format";
import { ErrorNote, Spinner, StateBadge } from "@/components/ui";

type Ev = { id: string; title: string; state: string; occurred_start: string | null; occurred_end: string | null; occurred_precision: string; latest_published: string | null };

export function TimelinePage() {
  const { tz, selection, setSelection } = useApp();
  const focus = useSearchParams().get("focus") ?? selection;
  const { data, error, loading, reload } = useApi<{ items: Ev[] }>("/api/events?limit=300");
  const [view, setView] = useState<"chart" | "table">("chart");
  const items = data?.items ?? [];
  const times = items.flatMap((e) => [e.occurred_start, e.occurred_end, e.latest_published]).filter(Boolean).map((t) => new Date(t!).getTime());
  const lo = Math.min(...times), hi = Math.max(...times);
  const span = Math.max(hi - lo, 3600_000);
  const W = 1000, rowH = 34, padL = 8, padR = 8;
  const x = (t: string) => padL + ((new Date(t).getTime() - lo) / span) * (W - padL - padR);
  const dated = items.filter((e) => e.occurred_start || e.latest_published).sort((a, b) => String(a.occurred_start ?? a.latest_published).localeCompare(String(b.occurred_start ?? b.latest_published)));
  const undated = items.filter((e) => !e.occurred_start);
  const ticks = !times.length ? [] : Array.from({ length: 6 }, (_, i) => new Date(lo + (span * i) / 5).toISOString());
  return (
    <div className="page" style={{ maxWidth: 1260 }}>
      <div className="page-head">
        <div><h1>Timeline</h1><p>When things happened compared with when they were reported. Times in {tz}.</p></div>
        <span className="spacer" />
        <div className="row" role="group" aria-label="View">
          <button className={`btn sm ${view === "chart" ? "primary" : ""}`} aria-pressed={view === "chart"} onClick={() => setView("chart")}>Chart</button>
          <button className={`btn sm ${view === "table" ? "primary" : ""}`} aria-pressed={view === "table"} onClick={() => setView("table")}>Table</button>
        </div>
      </div>
      {loading && !data && <Spinner />}
      {Boolean(error) && <ErrorNote error={error} onRetry={reload} />}
      {data && !items.length && <div className="card empty">No events in this workspace yet.</div>}
      {items.length > 0 && view === "chart" && (
        <div className="card" style={{ overflowX: "auto" }}>
          <div className="legend row" style={{ marginBottom: 8 }}>
            <span><i style={{ background: "var(--cyan)" }} />Occurred (bar = duration; hollow = approximate)</span>
            <span><i style={{ background: "var(--lavender)", borderRadius: 2 }} />Latest publication</span>
          </div>
          <svg viewBox={`0 0 ${W} ${dated.length * rowH + 30}`} width="100%" role="img" aria-label="Timeline chart. The table view has the same data.">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={x(t)} x2={x(t)} y1={0} y2={dated.length * rowH} stroke="var(--sep)" strokeDasharray="3 4" />
                <text x={x(t)} y={dated.length * rowH + 18} textAnchor={t === ticks[0] ? "start" : t === ticks[ticks.length - 1] ? "end" : "middle"} fill="var(--text-3)" fontSize="11">{fmtShort(t, tz)}</text>
              </g>
            ))}
            {dated.map((e, i) => {
              const y = i * rowH + rowH / 2;
              const sel = e.id === focus;
              return (
                <g key={e.id} onClick={() => setSelection(e.id)} style={{ cursor: "pointer" }}>
                  <rect x={0} y={i * rowH + 2} width={W} height={rowH - 4} fill={sel ? "color-mix(in srgb, var(--cyan) 12%, transparent)" : "transparent"} rx="4" />
                  {e.occurred_start && e.occurred_end && <rect x={x(e.occurred_start)} y={y - 4} width={Math.max(3, x(e.occurred_end) - x(e.occurred_start))} height={8} rx={3} fill="var(--cyan)" opacity="0.55" />}
                  {e.occurred_start && <circle cx={x(e.occurred_start)} cy={y} r={6} fill={e.occurred_precision === "exact" ? "var(--cyan)" : "none"} stroke="var(--cyan)" strokeWidth="2" />}
                  {e.latest_published && <rect x={x(e.latest_published) - 4} y={y - 4} width={8} height={8} fill="var(--lavender)" />}
                  <text x={Math.min(x(e.occurred_start ?? e.latest_published!) + 12, W - 260)} y={y - 9} fill="var(--text-2)" fontSize="11.5">{e.title.slice(0, 60)}</text>
                </g>
              );
            })}
          </svg>
          {undated.length > 0 && <p className="meta">{undated.length} event(s) have no known occurrence time and are listed in the table only.</p>}
        </div>
      )}
      {items.length > 0 && view === "table" && (
        <div className="card" style={{ padding: 0, overflowX: "auto" }}>
          <table className="table">
            <thead><tr><th>Event</th><th>State</th><th>Occurred</th><th>Latest publication</th></tr></thead>
            <tbody>{items.map((e) => <tr key={e.id} className={e.id === focus ? "selected" : undefined}><td><Link href={`/events/${e.id}`}>{e.title}</Link></td><td><StateBadge state={e.state} /></td><td>{e.occurred_start ? fmtTime(e.occurred_start, tz, e.occurred_precision) : "Unknown"}{e.occurred_end ? ` → ${fmtShort(e.occurred_end, tz)}` : ""}</td><td>{fmtTime(e.latest_published, tz)}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {focus && items.find((e) => e.id === focus) && <p className="meta" style={{ marginTop: 10 }}>Selected: <Link href={`/events/${focus}`}>{items.find((e) => e.id === focus)!.title}</Link></p>}
    </div>
  );
}
