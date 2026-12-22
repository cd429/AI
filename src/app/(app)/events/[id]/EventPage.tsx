"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApi } from "@/components/hooks";
import { useApp } from "@/components/AppContext";
import { api } from "@/components/api";
import { fmtTime, STATE_HELP } from "@/components/format";
import { ClaimsList, EvidenceCard, type EventDetail } from "@/components/Evidence";
import { ErrorNote, Spinner, StateBadge } from "@/components/ui";
import { NotebookPicker } from "@/components/NotebookPicker";
import { AssistantPanel } from "@/components/Assistant";

export function EventPage({ id }: { id: string }) {
  const { tz, setSelection, toast } = useApp();
  const router = useRouter();
  const { data: d, error, loading, reload } = useApi<EventDetail>(`/api/events/${encodeURIComponent(id)}`);
  const [pick, setPick] = useState(false);
  const [filter, setFilter] = useState<"all" | "official" | "dup">("all");
  useEffect(() => setSelection(id), [id, setSelection]);
  if (loading && !d) return <div className="page"><Spinner label="Loading event" /></div>;
  if (error) return <div className="page"><ErrorNote error={error} onRetry={reload} /><p><Link href="/dashboard">Back to Dashboard</Link></p></div>;
  if (!d) return null;
  const e = d.event;
  const ev = d.evidence.filter((r) => filter === "all" || (filter === "official" ? r.source_type === "official" : !!r.syndication_group));
  const pubs = d.evidence.map((r) => r.published_at).filter(Boolean).sort();
  return (
    <div className="page">
      <nav aria-label="Breadcrumb" className="meta" style={{ marginBottom: 8 }}><Link href="/dashboard">Dashboard</Link> / Event</nav>
      <div className="page-head">
        <div style={{ flex: 1, minWidth: 280 }}>
          <div className="row"><StateBadge state={e.state} /><span className="meta">{e.event_type.replace(/-/g, " ")} · version {e.version} · updated {fmtTime(e.updated_at, tz)}</span>{e.synthetic && <span className="badge training">Training • Fictional</span>}</div>
          <h1 style={{ marginTop: 8 }}>{e.title}</h1>
          {e.summary && <p>{e.summary}</p>}
        </div>
        <div className="row">
          <button className="btn primary" onClick={() => router.push("/vision?from=selection")}>Open in Vision</button>
          <button className="btn" onClick={() => setPick(true)}>Add evidence to notebook</button>
          <button className="btn" onClick={async () => { try { const r = await api<{ id: string }>("/api/reports", { body: { kind: "custom", eventIds: [id] } }); router.push(`/reports?open=${r.id}`); } catch (x) { toast((x as Error).message, "error"); } }}>Draft report</button>
        </div>
      </div>
      <div className="grid3" style={{ marginBottom: 16 }}>
        <div className="card flat"><div className="meta">Occurred</div>{e.occurred_start ? fmtTime(e.occurred_start, tz, e.occurred_precision) : "Unknown"}{e.occurred_end && <div className="meta">until {fmtTime(e.occurred_end, tz)}</div>}<div className="meta">Precision: {e.occurred_precision}</div></div>
        <div className="card flat"><div className="meta">First and latest publication</div>{fmtTime(pubs[0] ?? null, tz)}<div className="meta">latest {fmtTime(pubs[pubs.length - 1] ?? null, tz)}</div><div className="meta">Occurrence and publication times differ; both are shown.</div></div>
        <div className="card flat"><div className="meta">Where</div>{e.location_label ?? e.location_type}<div className="meta">Location type: {e.location_type}{e.location_type !== "point" ? " (no exact pin)" : ""}</div></div>
        <div className="card flat"><div className="meta">Independent support</div>{d.independentFamilies.length} source famil{d.independentFamilies.length === 1 ? "y" : "ies"}<div className="meta">{STATE_HELP[e.state]}</div></div>
      </div>
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.4fr) minmax(300px, 1fr)", alignItems: "start" }}>
        <div className="stack">
          <section className="card"><h2>Claims</h2><ClaimsList d={d} tz={tz} /></section>
          <section className="stack">
            <div className="row"><h2 style={{ margin: 0 }}>Evidence ({d.evidence.length})</h2><span className="spacer" />
              <div className="row" role="group" aria-label="Filter evidence">
                {(["all", "official", "dup"] as const).map((f) => <button key={f} className={`btn sm ${filter === f ? "primary" : ""}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === "all" ? "All" : f === "official" ? "Official" : "Syndicated copies"}</button>)}
              </div>
            </div>
            {ev.map((r) => <EvidenceCard key={r.id} r={r} tz={tz} refLabel={`S${d.evidence.indexOf(r) + 1}`} />)}
          </section>
        </div>
        <aside className="card" style={{ padding: 0 }} aria-label="Ask about this event">
          <h2 style={{ padding: "14px 14px 0" }}>Ask about this event</h2>
          <AssistantPanel eventIds={[id]} examples={["What is confirmed, and what is still unknown?", "Which sources disagree?", "When did it happen versus when was it reported?"]} />
        </aside>
      </div>
      {pick && <NotebookPicker recordIds={d.evidence.filter((r) => r.record_status !== "retracted").map((r) => r.id)} onClose={() => setPick(false)} />}
    </div>
  );
}
