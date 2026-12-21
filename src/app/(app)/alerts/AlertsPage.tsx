"use client";
import Link from "next/link";
import { useState } from "react";
import { useApi } from "@/components/hooks";
import { useApp } from "@/components/AppContext";
import { api, idemKey } from "@/components/api";
import { fmtTime } from "@/components/format";
import { ErrorNote, Spinner, StateBadge } from "@/components/ui";

type Rule = { id: string; name: string; rule: { query: string; officialOnly: boolean; hideUnverified: boolean; windowHours: number }; status: string; last_evaluated_at: string | null; alerts: number };
type Alert = { id: string; rule_name: string; event_id: string | null; record_id: string | null; why: string; status: string; created_at: string; title: string; state: string };

export function AlertsPage() {
  const { tz, toast, caps } = useApp();
  const rules = useApi<{ rules: Rule[] }>("/api/watch");
  const alerts = useApi<{ alerts: Alert[] }>("/api/alerts");
  const [f, setF] = useState({ name: "", query: caps?.synthetic ? "seawall road closure" : "", officialOnly: false, hideUnverified: true, windowHours: 24 });
  const [preview, setPreview] = useState<{ wouldMatch: number; items: { key: string; title: string; why: string }[]; note: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rule = { name: f.name || f.query.slice(0, 60), query: f.query, officialOnly: f.officialOnly, hideUnverified: f.hideUnverified, windowHours: f.windowHours, quietHours: null, cooldownMinutes: 60, delivery: "in-app" as const };
  const reloadAll = async () => { await rules.reload(); await alerts.reload(); };
  return (
    <div className="page">
      <div className="page-head"><div><h1>Alerts</h1><p>Watch a public topic or area. Alerts appear here only; nothing is emailed or sent anywhere.</p></div></div>
      <div className="grid2" style={{ alignItems: "start" }}>
        <section className="card stack" aria-labelledby="new-h">
          <h2 id="new-h" style={{ margin: 0 }}>New watch rule</h2>
          <label className="field">Topic or area<input className="input" value={f.query} onChange={(e) => { setF({ ...f, query: e.target.value }); setPreview(null); }} maxLength={300} placeholder="e.g. coastal flood advisory Harbor County" /></label>
          <label className="field">Name (optional)<input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={100} /></label>
          <div className="row">
            <label className="check"><input type="checkbox" checked={f.officialOnly} onChange={(e) => setF({ ...f, officialOnly: e.target.checked })} /> Official sources only</label>
            <label className="check"><input type="checkbox" checked={f.hideUnverified} onChange={(e) => setF({ ...f, hideUnverified: e.target.checked })} /> Skip unverified leads</label>
          </div>
          <label className="field" style={{ width: 200 }}>Look back
            <select className="select" value={f.windowHours} onChange={(e) => setF({ ...f, windowHours: Number(e.target.value) })}><option value={6}>6 hours</option><option value={24}>24 hours</option><option value={72}>3 days</option><option value={168}>7 days</option></select>
          </label>
          {err && <div className="notice err" role="alert">{err}</div>}
          <div className="row">
            <button className="btn" disabled={f.query.trim().length < 2} onClick={async () => { setErr(null); try { setPreview(await api("/api/watch/preview", { body: { rule } })); } catch (e) { setErr((e as Error).message); } }}>Preview matches</button>
            <button className="btn primary" disabled={!preview} onClick={async () => { try { await api("/api/watch", { body: { rule, idempotencyKey: idemKey("watch") } }); toast("Watch rule created."); setPreview(null); setF({ ...f, name: "", query: "" }); await reloadAll(); } catch (e) { setErr((e as Error).message); } }}>Create rule</button>
            {preview && <button className="btn ghost" onClick={() => setPreview(null)}>Cancel</button>}
          </div>
          {preview && (
            <div className="notice info" role="status">
              <strong>{preview.wouldMatch} current match(es).</strong> {preview.note}
              <ul className="meta">{preview.items.map((i) => <li key={i.key}>{i.title} — {i.why}</li>)}</ul>
            </div>
          )}
        </section>
        <section className="card stack" aria-labelledby="rules-h">
          <div className="row"><h2 id="rules-h" style={{ margin: 0 }}>Rules</h2><span className="spacer" /><button className="btn sm" onClick={async () => { try { const r = await api<{ rules: number; created: number }>("/api/watch/evaluate", { body: {} }); toast(`Checked ${r.rules} rule(s): ${r.created} new alert(s).`); await reloadAll(); } catch (e) { toast((e as Error).message, "error"); } }}>Check now</button></div>
          {rules.loading && !rules.data && <Spinner />}
          {Boolean(rules.error) && <ErrorNote error={rules.error} onRetry={rules.reload} />}
          {rules.data && !rules.data.rules.length && <p className="meta">No rules yet.</p>}
          <ul className="list">
            {rules.data?.rules.map((r) => (
              <li key={r.id} className="claim">
                <div className="row"><strong>{r.name}</strong><span className={`badge ${r.status === "active" ? "ok" : ""}`}>{r.status}</span><span className="spacer" />
                  <button className="btn sm ghost" onClick={async () => { await api(`/api/watch/${r.id}`, { method: "PATCH", body: { status: r.status === "active" ? "paused" : "active" } }); await rules.reload(); }}>{r.status === "active" ? "Pause" : "Resume"}</button>
                  <button className="btn sm ghost" onClick={async () => { await api(`/api/watch/${r.id}`, { method: "DELETE" }); await reloadAll(); }}>Delete</button>
                </div>
                <div className="meta">“{r.rule.query}” · last {r.rule.windowHours}h{r.rule.officialOnly ? " · official only" : ""} · {r.alerts} alert(s) · checked {fmtTime(r.last_evaluated_at, tz)}</div>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <section className="card" style={{ marginTop: 16, padding: 0 }} aria-labelledby="inbox-h">
        <h2 id="inbox-h" style={{ padding: "14px 14px 0" }}>Inbox</h2>
        {alerts.data && !alerts.data.alerts.length && <div className="empty">No alerts. Each event alerts once per rule; a correction creates one “Updated” alert.</div>}
        <ul className="list">
          {alerts.data?.alerts.map((a) => (
            <li key={a.id} className="item" style={{ cursor: "default", opacity: a.status === "withdrawn" ? 0.6 : 1 }}>
              <div className="row">{a.state && <StateBadge state={a.state} />}<span className={`badge ${a.status === "new" ? "warn" : ""}`}>{a.status}</span><span className="meta">{a.rule_name} · {fmtTime(a.created_at, tz)}</span></div>
              {a.event_id ? <Link className="item-title" href={`/events/${a.event_id}`}>{a.title}</Link> : a.record_id ? <Link className="item-title" href={`/records/${a.record_id}`}>{a.title}</Link> : <span className="item-title">{a.title}</span>}
              <span className="meta">Why: {a.why}{a.status === "withdrawn" ? " · withdrawn because the source was retracted" : ""}</span>
              {a.status !== "withdrawn" && (
                <div className="row">
                  {a.status !== "acknowledged" && <button className="btn sm" onClick={async () => { await api(`/api/alerts/${a.id}`, { method: "PATCH", body: { status: "acknowledged" } }); await alerts.reload(); }}>Acknowledge</button>}
                  <button className="btn sm ghost" onClick={async () => { await api(`/api/alerts/${a.id}`, { method: "PATCH", body: { status: "snoozed", snoozeHours: 4 } }); await alerts.reload(); }}>Snooze 4h</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
