"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, Layers, Minus, MoreHorizontal, Plus, RotateCcw } from "lucide-react";
import { MapView, type ContextTarget, type MapApi, type MapEvent } from "@/components/map/MapView";
import { useApp } from "@/components/AppContext";
import { api } from "@/components/api";
import { fmtShort, fmtTime, STATE_HELP } from "@/components/format";
import { StateBadge, Spinner, ErrorNote } from "@/components/ui";
import { ContextMenu, type MenuItem } from "@/components/ContextMenu";
import { EvidenceCard, ClaimsList, type EventDetail } from "@/components/Evidence";
import { AssistantPanel } from "@/components/Assistant";
import { NotebookPicker } from "@/components/NotebookPicker";

type Ev = MapEvent & { summary: string | null; occurred_start: string | null; updated_at?: string | null; occurred_precision: string; location_label: string | null; evidence_count: number; independent_reports: number; latest_published: string | null; has_official: boolean | null };
type Ungrouped = { id: string; title: string; publisher: string; source_type: string; published_at: string | null; location_type: string; evidence_state: string; record_status: string };
type Bucket = { index: number; start: string; end: string; count: number; exact: number; approximate: number };

const WINDOWS = [
  { v: "all", label: "Entire scope" },
  { v: "24", label: "Last 24 hours" },
  { v: "6", label: "Last 6 hours" },
  { v: "72", label: "Last 3 days" },
];

export function CommandCenter() {
  const { caps, tz, selection, setSelection, toast } = useApp();
  const router = useRouter();
  const [win, setWin] = useState("all");
  const [officialOnly, setOfficialOnly] = useState(false);
  const [hideUnverified, setHideUnverified] = useState(false);
  const [range, setRange] = useState<{ since: string; until: string } | null>(null);
  const [events, setEvents] = useState<Ev[]>([]);
  const [ungrouped, setUngrouped] = useState<Ungrouped[]>([]);
  const [buckets, setBuckets] = useState<{ buckets: Bucket[]; unknownTime: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<unknown>(null);
  const [tab, setTab] = useState<"list" | "details" | "ask">("list");
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [detailErr, setDetailErr] = useState<unknown>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MenuItem[] } | null>(null);
  const [layersOpen, setLayersOpen] = useState(false);
  const [layers, setLayers] = useState({ areas: true, labels: true, borders: true });
  const [pick, setPick] = useState<string[] | null>(null);
  const [fit, setFit] = useState<[number, number, number, number] | null>(null);
  const [inView, setInView] = useState(false);
  const [viewBbox, setViewBbox] = useState<[number, number, number, number] | null>(null);
  const [coords, setCoords] = useState<[number, number] | null>(null);
  const mapApi = useRef<MapApi | null>(null);
  const seq = useRef(0);

  const now = caps?.scenario ? new Date(caps.scenario.now) : new Date();
  const scenarioNow = caps?.scenario?.now;
  const viewKey = inView ? (viewBbox?.join(",") ?? "") : "";
  const filters = useMemo(() => {
    const p = new URLSearchParams();
    if (range) {
      p.set("since", range.since);
      p.set("until", range.until);
    } else if (win !== "all") {
      p.set("since", new Date(now.getTime() - Number(win) * 3600_000).toISOString());
      p.set("until", now.toISOString());
    }
    if (officialOnly) p.set("officialOnly", "true");
    if (hideUnverified) p.set("hideUnverified", "true");
    if (inView && viewBbox) p.set("bbox", viewBbox.map((n) => n.toFixed(4)).join(","));
    return p.toString();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win, officialOnly, hideUnverified, range, scenarioNow, inView, viewKey]);

  const load = useCallback(async () => {
    if (!caps) return;
    const my = ++seq.current;
    setLoading(true);
    try {
      // The newest 300 events often include many unlocated items (zone alerts, advisories), so located events are fetched
      // separately for the map and merged; nothing is invented or forced onto the map.
      const [e, loc, t] = await Promise.all([
        api<{ items: Ev[]; ungrouped: Ungrouped[] }>(`/api/events?${filters}&limit=300`),
        api<{ items: Ev[] }>(`/api/events?${filters}&located=true&limit=400&cursor=0`),
        api<{ buckets: Bucket[]; unknownTime: number }>(`/api/timeline?${filters}&buckets=24`),
      ]);
      if (my !== seq.current) return;
      const seen = new Set(e.items.map((x) => x.id));
      const now = Date.now();
      const key = (x: Ev) => Math.min(new Date(x.occurred_start ?? x.updated_at ?? 0).getTime() || 0, now);
      setEvents([...e.items, ...loc.items.filter((x) => !seen.has(x.id))].sort((a, b) => key(b) - key(a)));
      setUngrouped(e.ungrouped);
      setBuckets(t);
      setErr(null);
    } catch (x) {
      if (my === seq.current) setErr(x);
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [filters, caps]);
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selection || !selection.startsWith("evt_")) {
      setDetail(null);
      return;
    }
    let live = true;
    setDetailErr(null);
    api<EventDetail>(`/api/events/${encodeURIComponent(selection)}`).then(
      (d) => live && setDetail(d),
      (e) => live && (setDetail(null), setDetailErr(e)),
    );
    return () => {
      live = false;
    };
  }, [selection]);

  const select = (id: string | null) => {
    setSelection(id);
    if (id) setTab("details");
  };

  const eventMenu = (id: string, title: string, x: number, y: number) => {
    const ev = events.find((e) => e.id === id);
    setMenu({
      x, y, title,
      items: [
        { label: "Open details", run: () => select(id) },
        { label: "Open full event page", run: () => router.push(`/events/${encodeURIComponent(id)}`) },
        { label: "Open in Vision", run: () => { setSelection(id); router.push("/vision?from=selection"); } },
        { label: "Center map here", run: () => ev?.anchor && mapApi.current?.flyTo(ev.anchor.coordinates as [number, number], 10), disabled: ev?.anchor ? undefined : "This event has no map location" },
        { label: "Add evidence to notebook", run: async () => { const d = await api<EventDetail>(`/api/events/${encodeURIComponent(id)}`); setPick(d.evidence.filter((r) => r.record_status !== "retracted").map((r) => r.id)); } },
        { label: "Draft a report from this event", run: async () => { try { const r = await api<{ id: string }>("/api/reports", { body: { kind: "custom", eventIds: [id] } }); router.push(`/reports?open=${r.id}`); } catch (e) { toast((e as Error).message, "error"); } } },
        { label: "Show on timeline", run: () => router.push(`/timeline?focus=${encodeURIComponent(id)}`) },
      ],
    });
  };

  const onContext = (t: ContextTarget) => {
    if (t.eventId) return eventMenu(t.eventId, t.eventTitle ?? "Event", t.x, t.y);
    const ll = t.lngLat;
    setMenu({
      x: t.x, y: t.y,
      title: ll ? `${ll[1].toFixed(3)}°, ${ll[0].toFixed(3)}°` : "Map",
      items: [
        { label: "Search this area", disabled: ll ? undefined : "Point is off the globe", run: () => { const b: [number, number, number, number] = [ll![0] - 0.5, ll![1] - 0.5, ll![0] + 0.5, ll![1] + 0.5]; try { sessionStorage.setItem("meridian.pendingBbox", JSON.stringify(b)); } catch {} router.push("/search"); } },
        { label: "Show only events in view", run: () => setInView(true) },
        { label: "Copy coordinates", disabled: ll ? undefined : "Point is off the globe", run: () => { void navigator.clipboard?.writeText(`${ll![1]}, ${ll![0]}`); toast("Coordinates copied (lat, lon)."); setCoords(ll); } },
        { label: "Reset view", run: () => mapApi.current?.reset() },
      ],
    });
  };

  const sel = events.find((e) => e.id === selection) ?? null;
  const counts = { events: events.length, located: events.filter((e) => e.anchor).length, unlocatedRecords: ungrouped.filter((u) => u.location_type === "unlocated").length, ungrouped: ungrouped.length };
  const examples = caps?.synthetic
    ? ["What changed in Harbor County in the last 24 hours?", "What is confirmed, and what is still unknown?", "Is Seawall Road open?"]
    : ["What official hazard reports were issued today?", "What is confirmed about the latest earthquake?", "Which sources disagree?"];
  const maxCount = Math.max(1, ...(buckets?.buckets.map((b) => b.count) ?? [1]));
  const initial = caps?.scenario ? { center: caps.scenario.center, zoom: 7.2 } : { center: [-40, 25] as [number, number], zoom: 1.6 };

  return (
    <div className="cmd">
      <section className="stage" aria-label="Map stage">
        {caps && (
          <MapView
            events={events}
            selectedId={selection}
            onSelect={select}
            onContext={onContext}
            initial={initial}
            fitBbox={fit}
            scenario={!!caps.synthetic}
            layers={layers}
            apiRef={mapApi}
            onMove={(b) => setViewBbox(b)}
            label={caps.synthetic ? "Map of the fictional Harbor County scenario" : "World map of public events"}
          />
        )}
        <div className="stage-top">
          <div className="float scope" role="group" aria-label="Scope and time">
            <label className="sr-only" htmlFor="win">Time window</label>
            <select id="win" className="select" value={range ? "custom" : win} onChange={(e) => { setRange(null); setWin(e.target.value); }}>
              {WINDOWS.map((w) => <option key={w.v} value={w.v}>{w.label}</option>)}
              {range && <option value="custom">Selected bar: {fmtShort(range.since, tz)}</option>}
            </select>
            <button className={`btn sm ${officialOnly ? "primary" : ""}`} aria-pressed={officialOnly} onClick={() => setOfficialOnly((v) => !v)}>Official only</button>
            <button className={`btn sm hide-xs ${hideUnverified ? "primary" : ""}`} aria-pressed={hideUnverified} onClick={() => setHideUnverified((v) => !v)}>Hide unverified</button>
            <button className={`btn sm hide-xs ${inView ? "primary" : ""}`} aria-pressed={inView} onClick={() => setInView((v) => !v)} title="Limit the list to the current map view">In view</button>
            {(officialOnly || hideUnverified || range || win !== "all" || inView) && (
              <button className="btn sm ghost" onClick={() => { setOfficialOnly(false); setHideUnverified(false); setRange(null); setWin("all"); setInView(false); }}>Clear</button>
            )}
            {caps?.scenario && <span className="meta hide-xs" title="All relative times use the frozen scenario clock">Scenario clock {fmtTime(caps.scenario.now, tz)}</span>}
          </div>
          <span className="spacer" />
          <div style={{ position: "relative" }}>
            <button className="btn float" aria-expanded={layersOpen} aria-controls="layers-panel" onClick={() => setLayersOpen((o) => !o)}><Layers size={16} aria-hidden /> Layers</button>
            {layersOpen && (
              <div id="layers-panel" className="float layers stack" style={{ position: "absolute", right: 0, top: 44, gap: 8 }}>
                <strong>Layers</strong>
                <label className="check"><input type="checkbox" checked={layers.areas} onChange={(e) => setLayers({ ...layers, areas: e.target.checked })} /> Affected areas (approximate)</label>
                <label className="check"><input type="checkbox" checked={layers.labels} onChange={(e) => setLayers({ ...layers, labels: e.target.checked })} /> Place labels</label>
                <label className="check"><input type="checkbox" checked={layers.borders} onChange={(e) => setLayers({ ...layers, borders: e.target.checked })} /> Borders</label>
                <label className="check" title="Satellite imagery needs a NASA GIBS adapter that is not enabled"><input type="checkbox" disabled /> Imagery (not configured)</label>
                <hr className="divider" />
                <div className="legend" aria-label="Legend">
                  <span><i style={{ background: "#71ab8a" }} />Corroborated</span>
                  <span><i style={{ background: "#8faea9" }} />Reported</span>
                  <span><i style={{ background: "#c9a56f" }} />Disputed or unverified</span>
                  <span><i style={{ background: "#9caebb" }} />Corrected</span>
                  <span className="meta">Thick ring = official source. Dashed area = approximate extent. Clusters group nearby events; a cluster is not an event.</span>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="map-ctrls" role="group" aria-label="Map controls">
          <button className="btn icon" onClick={() => mapApi.current?.zoomIn()} aria-label="Zoom in"><Plus size={16} /></button>
          <button className="btn icon" onClick={() => mapApi.current?.zoomOut()} aria-label="Zoom out"><Minus size={16} /></button>
          <button className="btn icon" onClick={() => mapApi.current?.reset()} aria-label="Reset view"><RotateCcw size={16} /></button>
          <button className="btn icon" onClick={() => {
            const b = caps?.scenario?.bbox;
            if (b) return setFit([...b] as [number, number, number, number]);
            // Fit to the actual located events in view; with none, return to the world view.
            const pts = events.map((e) => e.anchor?.coordinates).filter((c): c is number[] => !!c && c.length >= 2);
            if (!pts.length) return mapApi.current?.reset();
            const xs = pts.map((c) => c[0]!), ys = pts.map((c) => c[1]!);
            setFit([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
          }} aria-label="Fit to events" title="Fit to located events"><Crosshair size={16} /></button>
        </div>
        {coords && <div className="float coords">{coords[1].toFixed(4)}, {coords[0].toFixed(4)}</div>}
        <div className="float tl-strip" aria-label="Timeline">
          <div className="row" style={{ marginBottom: 4 }}>
            <strong style={{ fontSize: 13 }}>Occurrence time</strong>
            <span className="meta tl-extra">{tz} · each bar is one time bin · {buckets?.unknownTime ?? 0} event(s) with unknown time are not drawn</span>
            <span className="spacer" />
            {range && <button className="btn sm ghost" onClick={() => setRange(null)}>Show all time</button>}
            <Link className="btn sm ghost" href="/timeline">Open timeline</Link>
          </div>
          <div className="tl-bars" role="group" aria-label="Events per time bin. Select a bar to filter.">
            {buckets?.buckets.length ? (
              buckets.buckets.map((b) => (
                <button
                  key={b.index}
                  className={b.count ? "" : "empty-bin"}
                  aria-pressed={range?.since === b.start}
                  aria-label={`${fmtShort(b.start, tz)} to ${fmtShort(b.end, tz)}: ${b.count} event(s)`}
                  title={`${fmtShort(b.start, tz)}–${fmtShort(b.end, tz)}: ${b.count}`}
                  onClick={() => setRange(range?.since === b.start ? null : { since: b.start, until: b.end })}
                >
                  <span className="bar" style={{ height: `${Math.max(4, (b.count / maxCount) * 100)}%` }} />
                </button>
              ))
            ) : (
              <span className="meta">No dated events in this scope.</span>
            )}
          </div>
        </div>
      </section>

      <aside className="side" aria-label="Evidence panel">
        <div className="tabs" role="tablist">
          {(["list", "details", "ask"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} aria-controls={`panel-${t}`} id={`tab-${t}`} onClick={() => setTab(t)}>
              {t === "list" ? `Developments (${counts.events})` : t === "details" ? "Details" : "Ask"}
            </button>
          ))}
        </div>
        <div className="side-body">
          {tab === "list" && (
            <div id="panel-list" role="tabpanel" aria-labelledby="tab-list">
              <div style={{ padding: "8px 12px" }} className="meta">
                {counts.events} canonical events ({counts.located} on the map) · {counts.ungrouped} records not grouped into any event.{" "}
                <span title="Syndicated copies of the same article count once. An event is corroborated only with two independent source families.">How counts work</span>
              </div>
              {loading && <div style={{ padding: 12 }}><Spinner label="Loading events" /></div>}
              {Boolean(err) && <div style={{ padding: 12 }}><ErrorNote error={err} onRetry={load} /></div>}
              {!loading && !err && !events.length && (
                <div className="empty">
                  {!caps?.synthetic && !caps?.collection.enabled
                    ? <>No eligible sources: collection is off ({caps?.collection.reason}). Nothing has been searched, so an empty map is not a quiet world. <Link href="/sources">Review sources</Link>.</>
                    : !caps?.synthetic && caps && caps.sources.current === 0
                      ? <>No source has returned data yet, so nothing is stored to show. <Link href="/sources">Check source status</Link> or run a <Link href="/query">query</Link>.</>
                      : <>No stored events match these filters in the {caps?.sources.current ?? 0} source(s) with current data. Sources that are failing or not connected were not included.</>}
                </div>
              )}
              <ul className="list" aria-label="Events">
                {events.map((e) => (
                  <li key={e.id} style={{ position: "relative" }}>
                    <button
                      className="item"
                      aria-current={e.id === selection ? "true" : undefined}
                      onClick={() => select(e.id)}
                      onContextMenu={(ev) => { ev.preventDefault(); eventMenu(e.id, e.title, ev.clientX, ev.clientY); }}
                      onKeyDown={(ev) => { if ((ev.shiftKey && ev.key === "F10") || ev.key === "ContextMenu") { ev.preventDefault(); const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(); eventMenu(e.id, e.title, r.left + 20, r.top + 20); } }}
                    >
                      <span className="row" style={{ gap: 6 }}>
                        <StateBadge state={e.state} />
                        {e.has_official && <span className="badge official">Official source</span>}
                        <span className="meta">{e.event_type.replace(/-/g, " ")}</span>
                      </span>
                      <span className="item-title" style={{ paddingRight: 30 }}>{e.title}</span>
                      <span className="meta">
                        {e.occurred_start ? fmtTime(e.occurred_start, tz, e.occurred_precision) : "Occurrence time unknown"} · {e.location_label ?? (e.anchor ? e.location_type : "not located")} · {e.independent_reports} independent report(s), {e.evidence_count} record(s)
                      </span>
                    </button>
                    <button className="btn ghost icon sm" style={{ position: "absolute", right: 6, top: 8 }} aria-label={`Actions for ${e.title}`} onClick={(ev) => { const r = ev.currentTarget.getBoundingClientRect(); eventMenu(e.id, e.title, r.left - 180, r.bottom + 4); }}>
                      <MoreHorizontal size={16} />
                    </button>
                  </li>
                ))}
              </ul>
              {ungrouped.length > 0 && (
                <section style={{ padding: "12px" }}>
                  <h3 style={{ fontSize: 14 }}>Not grouped into an event ({ungrouped.length})</h3>
                  <p className="meta">Unlocated items, unrelated stories and unverified leads stay visible here instead of being forced onto the map.</p>
                  <ul className="list">
                    {ungrouped.map((u) => (
                      <li key={u.id}>
                        <Link className="item" href={`/records/${encodeURIComponent(u.id)}`} style={{ textDecoration: "none" }}>
                          <span className="row" style={{ gap: 6 }}>
                            <span className={`badge ${u.source_type}`}>{u.source_type}</span>
                            {u.record_status !== "current" && <span className="badge retracted">{u.record_status}</span>}
                            {u.evidence_state === "unverified" && <StateBadge state="unverified" />}
                          </span>
                          <span className="item-title">{u.title}</span>
                          <span className="meta">{u.publisher} · {fmtTime(u.published_at, tz)} · {u.location_type === "unlocated" ? "not located" : u.location_type}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
          {tab === "details" && (
            <div id="panel-details" role="tabpanel" aria-labelledby="tab-details" style={{ padding: 12 }} className="stack">
              {!selection && <div className="empty">Select an event on the map or in Developments.</div>}
              {Boolean(detailErr) && <ErrorNote error={detailErr} />}
              {selection && !detail && !detailErr && <Spinner label="Loading event" />}
              {detail && (
                <>
                  <div className="stack" style={{ gap: 6 }}>
                    <div className="row"><StateBadge state={detail.event.state} /><span className="meta">{detail.event.event_type.replace(/-/g, " ")} · v{detail.event.version}</span></div>
                    <h2 style={{ margin: 0 }}>{detail.event.title}</h2>
                    {detail.event.summary && <p className="muted" style={{ margin: 0 }}>{detail.event.summary}</p>}
                    <p className="meta" style={{ margin: 0 }} title={STATE_HELP[detail.event.state]}>
                      Occurred {detail.event.occurred_start ? fmtTime(detail.event.occurred_start, tz, detail.event.occurred_precision) : "at an unknown time"} · {detail.event.location_label ?? detail.event.location_type} · {detail.independentFamilies.length} independent source famil{detail.independentFamilies.length === 1 ? "y" : "ies"}
                    </p>
                    <div className="row">
                      <Link className="btn sm primary" href={`/events/${encodeURIComponent(detail.event.id)}`}>Full event page</Link>
                      <Link className="btn sm" href="/vision?from=selection">Open in Vision</Link>
                      <button className="btn sm" onClick={() => setPick(detail.evidence.filter((r) => r.record_status !== "retracted").map((r) => r.id))}>Add to notebook</button>
                      <button className="btn sm ghost" onClick={(ev) => { const r = ev.currentTarget.getBoundingClientRect(); eventMenu(detail.event.id, detail.event.title, r.left, r.bottom + 4); }}>More…</button>
                    </div>
                  </div>
                  <ClaimsList d={detail} tz={tz} />
                  <h3>Evidence ({detail.evidence.length})</h3>
                  {detail.evidence.map((r, i) => <EvidenceCard key={r.id} r={r} tz={tz} refLabel={`S${i + 1}`} />)}
                </>
              )}
              {sel === null && selection && detail === null && !detailErr && <span className="meta">The selected item is outside the current filters.</span>}
            </div>
          )}
          {tab === "ask" && (
            <div id="panel-ask" role="tabpanel" aria-labelledby="tab-ask">
              <AssistantPanel eventIds={selection?.startsWith("evt_") ? [selection] : undefined} examples={examples} onAction={(s) => {
                if (s.action === "show_timeline") router.push("/timeline");
                else if (s.action === "show_graph") router.push("/graph");
                else if (s.action === "create_report_draft") router.push("/reports?new=1");
                else if (s.action === "show_public_event" && typeof s.params.eventId === "string") select(s.params.eventId);
                else if (s.action === "set_source_filter") setOfficialOnly(true);
                else toast(`“${s.label}” is available from the matching page.`);
              }} />
            </div>
          )}
        </div>
      </aside>
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
      {pick && <NotebookPicker recordIds={pick} onClose={() => setPick(null)} />}
    </div>
  );
}
