"use client";
import { useState } from "react";
import { useApi } from "@/components/hooks";
import { useApp } from "@/components/AppContext";
import { api } from "@/components/api";
import { fmtTime, rel } from "@/components/format";
import { ErrorNote, Spinner } from "@/components/ui";
import { safeHref } from "@/components/Evidence";

type Src = {
  manifest: { id: string; name: string; tier: string; category: string; access: string; reviewState: string; runnable: boolean; cannot?: string; docsUrl?: string; termsUrl?: string; rights: { excerpt: boolean; export: boolean; cache: boolean; modelProcessing?: boolean }; cadenceSec: number; description?: string; publisherType?: string; credentialNames: string[] };
  state: string; inMode: boolean;
  config: { enabled: boolean; approvedAt: string | null; simulatedOutage: boolean; lastAttemptAt: string | null; lastSuccessAt: string | null; lastStatus: string; lastError: string | null; itemCount: number; nextEligibleAt: string | null } | null;
  lastRun: { status: string; started_at: string; fetched: number; inserted: number; updated: number; quarantined: number; error_msg: string | null } | null;
  quarantined: number;
};
const cls = (s: string) => (/^Current/.test(s) ? "ok" : /Error|Degraded/.test(s) ? "error" : /Stale|Rate|Cached|Awaiting|Recent/.test(s) ? "warn" : "");

export function SourcesPage() {
  const { caps, tz, toast, refreshCaps } = useApp();
  const { data, error, loading, reload } = useApi<Src[]>("/api/sources");
  const [filter, setFilter] = useState<"all" | "runnable" | "off">("all");
  const [ack, setAck] = useState<string | null>(null);
  const live = caps?.mode === "public-research";
  const patch = async (id: string, b: Record<string, unknown>, msg: string) => {
    try { await api(`/api/sources/${id}`, { method: "PATCH", body: b }); toast(msg); await reload(); await refreshCaps(); } catch (e) { toast((e as Error).message, "error"); }
  };
  const rows = (data ?? []).filter((s) => s.inMode && (filter === "all" || (filter === "runnable" ? s.manifest.runnable : !s.manifest.runnable)));
  const outside = (data ?? []).filter((s) => !s.inMode);
  return (
    <div className="page" style={{ maxWidth: 1260 }}>
      <div className="page-head">
        <div><h1>Sources</h1><p>Every source and its real state. Nothing shows as “Current” until it has actually been fetched.</p></div>
        <span className="spacer" />
        {live && (
          <button className="btn" onClick={async () => { try { await api("/api/sources/pause", { body: { paused: !caps?.collection.paused } }); await refreshCaps(); toast(caps?.collection.paused ? "Collection resumed." : "All external collection paused."); } catch (e) { toast((e as Error).message, "error"); } }}>
            {caps?.collection.paused ? "Resume collection" : "Pause all collection"}
          </button>
        )}
      </div>
      {live && !caps?.collection.enabled && <div className="notice" style={{ marginBottom: 12 }}>External collection is switched off on this server ({caps?.collection.reason}). Sources can be approved, but nothing is fetched until it is turned on.</div>}
      {caps?.synthetic && <div className="notice info" style={{ marginBottom: 12 }}>Training mode uses fictional fixture sources only. The outage switch below exists only here, to show how Nexavryn behaves when a source fails.</div>}
      <div className="row" style={{ marginBottom: 12 }} role="group" aria-label="Filter sources">
        {(["all", "runnable", "off"] as const).map((f) => <button key={f} className={`btn sm ${filter === f ? "primary" : ""}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === "all" ? "All" : f === "runnable" ? "Can run" : "Not available"}</button>)}
      </div>
      {loading && !data && <Spinner />}
      {Boolean(error) && <ErrorNote error={error} onRetry={reload} />}
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="table">
          <caption className="sr-only">Sources and their state</caption>
          <thead><tr><th scope="col">Source</th><th scope="col">State</th><th scope="col">Last success</th><th scope="col">Rights</th><th scope="col">Controls</th></tr></thead>
          <tbody>
            {rows.map((s) => {
              const docs = safeHref(s.manifest.docsUrl ?? null);
              return (
                <tr key={s.manifest.id}>
                  <td style={{ minWidth: 220 }}><strong>{s.manifest.name}</strong><div className="meta">{s.manifest.category} · {s.manifest.tier} · {s.manifest.access}</div>{docs && <a className="meta" href={docs} target="_blank" rel="noopener noreferrer">Documentation</a>}</td>
                  <td><span className={`badge ${cls(s.state)}`}>{s.state}</span>{(s.config?.lastError || s.manifest.cannot) && <div className="meta" style={{ maxWidth: 260 }}>{s.config?.lastError ?? s.manifest.cannot}</div>}{s.quarantined > 0 && <div className="meta">{s.quarantined} item(s) quarantined</div>}</td>
                  <td className="meta">{s.config?.lastSuccessAt ? <span title={fmtTime(s.config.lastSuccessAt, tz)}>{rel(s.config.lastSuccessAt)}</span> : "never"}{s.lastRun && <div>last run {s.lastRun.status}: {s.lastRun.fetched} fetched, {s.lastRun.inserted} new</div>}</td>
                  <td className="meta">{s.manifest.rights.excerpt ? "excerpt" : "metadata only"} · {s.manifest.rights.export ? "export ok" : "no export"}</td>
                  <td style={{ minWidth: 200 }}>
                    <div className="row">
                      {s.manifest.tier === "fixture" ? (
                        <>
                          {s.manifest.id !== "fx-harbor-radio" && <button className="btn sm" onClick={() => patch(s.manifest.id, { simulatedOutage: !s.config?.simulatedOutage }, s.config?.simulatedOutage ? "Outage cleared." : "Simulated outage on. Searches will show this source as failed with cached data.")}>{s.config?.simulatedOutage ? "End simulated outage" : "Simulate outage"}</button>}
                        </>
                      ) : s.manifest.runnable && live ? (
                        <>
                          {!s.config?.approvedAt ? (
                            ack === s.manifest.id ? (
                              <span className="stack" style={{ gap: 6 }}>
                                <span className="meta">I reviewed this source&apos;s terms and will use it only for public-event research.</span>
                                <span className="row"><button className="btn sm primary" onClick={() => { setAck(null); void patch(s.manifest.id, { approve: true, rightsAck: true }, "Source approved."); }}>Approve</button><button className="btn sm ghost" onClick={() => setAck(null)}>Cancel</button></span>
                              </span>
                            ) : <button className="btn sm" onClick={() => setAck(s.manifest.id)}>Review & approve</button>
                          ) : (
                            <>
                              <button className="btn sm" onClick={() => patch(s.manifest.id, { enabled: !s.config?.enabled }, s.config?.enabled ? "Disabled." : "Enabled.")}>{s.config?.enabled ? "Disable" : "Enable"}</button>
                              <button className="btn sm ghost" onClick={async () => { try { const r = await api<{ status: string; fetched?: number; accepted?: number; message?: string }>(`/api/sources/${s.manifest.id}/test`, { body: {} }); toast(`Test: ${r.status}${r.accepted !== undefined ? `, ${r.accepted} valid item(s)` : ""}${r.message ? ` — ${r.message}` : ""}`); } catch (e) { toast((e as Error).message, "error"); } }}>Test</button>
                              {s.config?.enabled && <button className="btn sm ghost" onClick={async () => { try { const r = await api<{ status: string; inserted?: number }>(`/api/sources/${s.manifest.id}/run`, { body: {} }); toast(`Run: ${r.status}${r.inserted !== undefined ? `, ${r.inserted} new` : ""}`); await reload(); } catch (e) { toast((e as Error).message, "error"); } }}>Fetch now</button>}
                            </>
                          )}
                        </>
                      ) : <span className="meta">{s.manifest.runnable ? "Available in Public research mode" : "—"}</span>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {outside.length > 0 && <p className="meta" style={{ marginTop: 12 }}>{outside.length} source(s) belong to the other mode and are hidden here.</p>}
    </div>
  );
}
