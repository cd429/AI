"use client";
import { Fragment, useState } from "react";
import { useApi } from "@/components/hooks";
import { useApp } from "@/components/AppContext";
import { api } from "@/components/api";
import { fmtTime, rel } from "@/components/format";
import { ErrorNote, Spinner } from "@/components/ui";
import { safeHref } from "@/components/Evidence";

const ID_KINDS: Record<string, string> = { "nvd-cve": "CVE ID", "gleif-lei": "LEI", "ror-orgs": "ROR ID", openalex: "DOI", "fda-food-enforcement": "Recall no.", "fda-drug-enforcement": "Recall no.", "fda-device-enforcement": "Recall no.", "federal-register": "FR doc no." };
const GROUPS: [string, string[]][] = [
  ["Public records & registries", ["registry", "government", "court", "directory"]],
  ["Hazards, health, security & advisories", ["hazard", "weather", "advisory", "health", "cyber", "space-weather", "imagery"]],
  ["News archives", ["news"]],
  ["Public social topic search", ["community"]],
  ["Academic & reference", ["academic", "reference"]],
  ["Commercial / restricted (not connected)", ["licensed"]],
  ["Training fixtures", ["fixture"]],
];
function queryTypes(s: Src): string {
  const c = s.manifest.capabilities;
  if (!c) return "—";
  const out: string[] = [];
  if (c.keywordSearch === "native") out.push("keyword (live)"); else if (c.keywordSearch === "local-filter") out.push("keyword (stored)");
  if (ID_KINDS[s.manifest.id]) out.push(`exact ${ID_KINDS[s.manifest.id]}`);
  if (c.dateFilter !== "none") out.push(`date (${c.dateFilter === "native" ? "provider" : "stored"})`);
  if (c.geographic !== "none") out.push(`geo: ${c.geographic}`);
  return out.join(" · ") || "none";
}

type Src = {
  manifest: { id: string; name: string; tier: string; category: string; access: string; reviewState: string; runnable: boolean; cannot?: string; docsUrl?: string; termsUrl?: string; rights: { excerpt: boolean; export: boolean; cache: boolean; modelProcessing?: boolean }; cadenceSec: number; description?: string; publisherType?: string; credentialNames: string[]; rateLimit?: string; hosts?: string[]; approvedUse?: string; capabilities?: { keywordSearch: string; dateFilter: string; geographic: string; history: string; language: string } };
  state: string; inMode: boolean; availability?: string;
  profile?: { integration: string; auth: string; credentialsConfigured: boolean; licensing: string; permittedPurposes: string; usageLimits: string; cost: string; connectable: boolean };
  config: { enabled: boolean; approvedAt: string | null; simulatedOutage: boolean; lastAttemptAt: string | null; lastSuccessAt: string | null; lastStatus: string; lastError: string | null; itemCount: number; nextEligibleAt: string | null } | null;
  lastRun: { status: string; started_at: string; fetched: number; inserted: number; updated: number; quarantined: number; error_msg: string | null } | null;
  quarantined: number;
};
const INTEGRATION: Record<string, string> = { "government-open-data": "Government open-data API", "official-rest": "Official REST API", "commercial-licensed": "Commercially licensed", "agency-rms": "Agency RMS", "external-portal": "External investigative portal", "agency-dataset": "Agency-owned dataset", community: "Public social platform", publisher: "Publisher feed", fixture: "Training fixture (fictional)" };
const cls = (s: string) => (/^Current/.test(s) ? "ok" : /Error|Degraded/.test(s) ? "error" : /Stale|Rate|Cached|Awaiting|Recent/.test(s) ? "warn" : "");

const RESOURCES: { name: string; href: string; note: string }[] = [
  { name: "ICANN Registration Data Lookup", href: "https://lookup.icann.org/", note: "Official manual domain lookup. NEXAVRYN's own domain tool uses registry RDAP and keeps no registrant contacts." },
  { name: "VirusTotal", href: "https://www.virustotal.com/", note: "Manual reputation check. Not connected: no key, no uploads, no scans from NEXAVRYN." },
  { name: "FL511 (Florida traveler information)", href: "https://fl511.com/", note: "Official road conditions. Link only; cameras are never scraped or aggregated." },
  { name: "Claim Your Cash Florida", href: "https://claimyourcashfl.gov/", note: "Florida's official unclaimed-property search (formerly Florida Treasure Hunt). Self-service; nothing is sent from NEXAVRYN." },
  { name: "MissingMoney (NAUPA)", href: "https://missingmoney.com/", note: "Free multistate unclaimed-property search. Self-service; nothing is sent from NEXAVRYN." },
];

export function SourcesPage() {
  const { caps, tz, toast, refreshCaps } = useApp();
  const { data, error, loading, reload } = useApi<Src[]>("/api/sources");
  const [filter, setFilter] = useState<"all" | "runnable" | "off">("all");
  const [ack, setAck] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<{ ranAt: string; sources: { sourceId: string; status: string; fetched: number; inserted: number; message?: string }[] } | null>(null);
  const runAll = async () => {
    setRunning(true);
    try {
      const r = await api<NonNullable<typeof summary>>("/api/sources/refresh", { body: {} });
      setSummary(r);
      const ok = r.sources.filter((x) => ["complete", "partial", "not-modified"].includes(x.status)).length;
      toast(`Ran ${r.sources.length} sources: ${ok} succeeded, ${r.sources.length - ok} did not.`);
      await reload();
    } catch (e) { toast((e as Error).message, "error"); } finally { setRunning(false); }
  };
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const live = caps?.mode === "public-research";
  const patch = async (id: string, b: Record<string, unknown>, msg: string) => {
    try { await api(`/api/sources/${id}`, { method: "PATCH", body: b }); toast(msg); await reload(); await refreshCaps(); } catch (e) { toast((e as Error).message, "error"); }
  };
  const rows = (data ?? []).filter((s) => s.inMode && (filter === "all" || (filter === "runnable" ? s.manifest.runnable : !s.manifest.runnable)));
  const outside = (data ?? []).filter((s) => !s.inMode);
  return (
    <div className="page" style={{ maxWidth: 1260 }}>
      <div className="page-head">
        <div><h1>Data Sources</h1><p>Every provider adapter: connection status, authentication, licensing, permitted purposes, usage limits, cost and availability. Providers without valid credentials or authorization show <strong>Not Connected</strong>; nothing is simulated.</p></div>
        <span className="spacer" />
        {live && caps?.collection.enabled && !caps?.collection.paused && (
          <button className="btn primary" disabled={running} onClick={runAll} style={{ marginRight: 8 }}>{running ? "Running all sources…" : "Run all sources now"}</button>
        )}
        {live && (
          <button className="btn" onClick={async () => { try { await api("/api/sources/pause", { body: { paused: !caps?.collection.paused } }); await refreshCaps(); toast(caps?.collection.paused ? "Collection resumed." : "All external collection paused."); } catch (e) { toast((e as Error).message, "error"); } }}>
            {caps?.collection.paused ? "Resume collection" : "Pause all collection"}
          </button>
        )}
      </div>
      {live && !caps?.collection.enabled && <div className="notice" style={{ marginBottom: 12 }}>External collection is switched off on this server ({caps?.collection.reason}). Sources can be approved, but nothing is fetched until it is turned on.</div>}
      {summary && (
        <div className="card" style={{ marginBottom: 12 }} aria-live="polite">
          <strong>Last run-all · {fmtTime(summary.ranAt, tz)}</strong>
          <ul className="ds-run-list">
            {summary.sources.map((x) => (
              <li key={x.sourceId} className={["complete", "partial", "not-modified"].includes(x.status) ? "ok" : "error"}>
                <code>{x.sourceId}</code> {x.status.toUpperCase()} · {x.fetched} fetched, {x.inserted} new{x.message ? ` · ${x.message}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
      {caps?.synthetic && <div className="notice info" style={{ marginBottom: 12 }}>Training mode uses fictional fixture sources only. The outage switch below exists only here, to show how Nexavryn behaves when a source fails.</div>}
      <div className="row" style={{ marginBottom: 12 }} role="group" aria-label="Filter sources">
        {(["all", "runnable", "off"] as const).map((f) => <button key={f} className={`btn sm ${filter === f ? "primary" : ""}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === "all" ? "All" : f === "runnable" ? "Can run" : "Not available"}</button>)}
      </div>
      {loading && !data && <Spinner />}
      {Boolean(error) && <ErrorNote error={error} onRetry={reload} />}
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="table">
          <caption className="sr-only">Sources and their state</caption>
          <thead><tr><th scope="col">Provider</th><th scope="col">Connection</th><th scope="col">Query types</th><th scope="col">Authentication &amp; cost</th><th scope="col">Last successful retrieval</th><th scope="col">Controls</th></tr></thead>
          {GROUPS.map(([gname, cats]) => { const list = rows.filter((x) => cats.includes(x.manifest.category)); if (!list.length) return null; return (
          <tbody key={gname}>
            <tr className="grp-row"><th colSpan={6} scope="colgroup">{gname} <span className="meta">· {list.length}</span></th></tr>
            {list.map((s) => {
              const docs = safeHref(s.manifest.docsUrl ?? null);
              return (
                <Fragment key={s.manifest.id}>
                <tr>
                  <td style={{ minWidth: 220 }}><button type="button" className="linkish ds-name" aria-expanded={open.has(s.manifest.id)} onClick={() => toggle(s.manifest.id)}>{open.has(s.manifest.id) ? "▾" : "▸"} <strong>{s.manifest.name}</strong></button><div className="meta">{INTEGRATION[s.profile?.integration ?? ""] ?? s.manifest.category} · {s.manifest.category}</div>{docs && <a className="meta" href={docs} target="_blank" rel="noopener noreferrer">Documentation</a>}</td>
                  <td><span className={`badge ${cls(s.state)}`}>{s.state}</span>{s.availability && <div className="meta">Service: {s.availability}</div>}{(s.config?.lastError || s.manifest.cannot) && <div className="meta" style={{ maxWidth: 260 }}>{s.config?.lastError ?? s.manifest.cannot}</div>}{s.quarantined > 0 && <div className="meta">{s.quarantined} item(s) quarantined</div>}</td>
                  <td className="meta" style={{ minWidth: 150 }}>{queryTypes(s)}</td>
                  <td className="meta" style={{ maxWidth: 280 }}>{s.profile?.auth ?? s.manifest.access}<div>Cost: {s.profile?.cost ?? "—"}</div></td>
                  <td className="meta">{s.config?.lastSuccessAt ? <span title={fmtTime(s.config.lastSuccessAt, tz)}>{rel(s.config.lastSuccessAt)}</span> : "never"}{s.lastRun && <div>last run {s.lastRun.status}: {s.lastRun.fetched} fetched, {s.lastRun.inserted} new</div>}</td>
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
                {open.has(s.manifest.id) && (
                  <tr className="ds-detail">
                    <td colSpan={6}>
                      <dl className="rs-grid">
                        <dt>Description</dt><dd>{s.manifest.description ?? "—"}</dd>
                        <dt>Licensing</dt><dd>{s.profile?.licensing ?? "—"}</dd>
                        <dt>Permitted purposes</dt><dd>{s.profile?.permittedPurposes ?? s.manifest.approvedUse ?? "—"}</dd>
                        <dt>Usage limits</dt><dd>{s.profile?.usageLimits ?? s.manifest.rateLimit ?? "—"}</dd>
                        <dt>Search cost</dt><dd>{s.profile?.cost ?? "—"}</dd>
                        <dt>Restrictions</dt><dd>{s.manifest.cannot ?? "—"}</dd>
                        <dt>Retained data</dt><dd>{s.manifest.rights.excerpt ? "Excerpt + link" : s.manifest.rights.cache ? "Metadata + link" : "Nothing retained"} · {s.manifest.rights.export ? "export permitted" : "no export"} · {s.manifest.rights.modelProcessing ? "model processing permitted" : "no model processing"}</dd>
                        <dt>Hosts</dt><dd className="mono">{s.manifest.hosts?.join(", ") || "—"}</dd>
                        <dt>Coverage</dt><dd>{s.manifest.capabilities?.history ?? "—"} · {s.manifest.capabilities?.language ?? ""}</dd>
                        <dt>Items stored</dt><dd>{s.config?.itemCount ?? 0}{s.config?.nextEligibleAt ? ` · next eligible ${fmtTime(s.config.nextEligibleAt, tz)}` : ""}</dd>
                      </dl>
                    </td>
                  </tr>
                )}
              </Fragment>
              );
            })}
          </tbody>
          ); })}
        </table>
      </div>
      {outside.length > 0 && <p className="meta" style={{ marginTop: 12 }}>{outside.length} source(s) belong to the other mode and are hidden here.</p>}
      <div className="card" style={{ marginTop: 16 }}>
        <h2 style={{ margin: "0 0 4px", fontSize: 15 }}>Official resources (link-only)</h2>
        <p className="meta" style={{ margin: "0 0 8px" }}>These open the provider&apos;s own site in a new tab with nothing pre-filled. They are not connected sources and are never searched automatically.</p>
        <ul className="ds-resources">
          {RESOURCES.map((r) => <li key={r.href}><a href={r.href} target="_blank" rel="noopener noreferrer">{r.name}</a> <span className="meta">· {r.note}</span></li>)}
        </ul>
      </div>
    </div>
  );
}
