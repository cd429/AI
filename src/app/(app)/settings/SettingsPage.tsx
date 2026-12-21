"use client";
import { useEffect, useState } from "react";
import { useApi } from "@/components/hooks";
import { useApp } from "@/components/AppContext";
import { api } from "@/components/api";
import { fmtTime } from "@/components/format";

const TZS = ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "UTC", "Europe/London", "Europe/Berlin", "Asia/Tokyo", "Australia/Sydney"];

export function SettingsPage() {
  const { caps, refreshCaps, toast, tz } = useApp();
  const prefs = useApi<{ preferences: Record<string, unknown> }>("/api/settings");
  const [theme, setTheme] = useState("dark");
  const [motion, setMotion] = useState("system");
  const [resetConfirm, setResetConfirm] = useState(false);
  useEffect(() => {
    setTheme(localStorage.getItem("meridian.theme") ?? "dark");
    setMotion(localStorage.getItem("meridian.motion") ?? "system");
  }, []);
  const applyTheme = (t: string) => {
    setTheme(t);
    localStorage.setItem("meridian.theme", t);
    document.documentElement.dataset.theme = t;
  };
  const applyMotion = (m: string) => {
    setMotion(m);
    if (m === "system") { localStorage.removeItem("meridian.motion"); delete document.documentElement.dataset.motion; }
    else { localStorage.setItem("meridian.motion", m); document.documentElement.dataset.motion = m; }
  };
  const savePref = async (k: string, v: unknown) => {
    try { await api("/api/settings", { method: "PUT", body: { [k]: v } }); await prefs.reload(); await refreshCaps(); toast("Saved."); } catch (e) { toast((e as Error).message, "error"); }
  };
  const rows: [string, string, string][] = caps
    ? [
        ["Database", caps.db === "up" ? "Connected" : "Down", caps.db === "up" ? "ok" : "error"],
        [caps.worker.runtime === "hosted" ? "Collection runtime" : "Background worker", caps.worker.runtime === "hosted" ? (caps.worker.lastHeartbeat ? `Hosted: searches fetch on demand; due sources refresh when you open the live workspace (at most every 10 min) and by a daily cron. Last pass ${fmtTime(caps.worker.lastHeartbeat, tz)}.` : "Hosted: searches fetch on demand. No background pass yet; one runs when you open the live workspace.") : caps.worker.state === "running" ? `Running (last beat ${fmtTime(caps.worker.lastHeartbeat, tz)})` : caps.worker.state === "stale" ? `Stale since ${fmtTime(caps.worker.lastHeartbeat, tz)}` : "Not seen yet. Start it with pnpm worker.", caps.worker.state === "running" ? "ok" : "warn"],
        ["Answers", caps.model.label + (caps.model.reason ? ` — ${caps.model.reason}` : ""), "ok"],
        ["External collection", caps.collection.reason, caps.collection.enabled && !caps.collection.paused ? "ok" : ""],
        ["Map", caps.map.offline ? "Local Natural Earth basemap (works offline)" : caps.map.provider, "ok"],
        ["Sources", `${caps.sources.current} current, ${caps.sources.stale} stale, ${caps.sources.failing} failing, ${caps.sources.disabled} disabled`, caps.sources.failing ? "warn" : "ok"],
      ]
    : [];
  return (
    <div className="page" style={{ maxWidth: 900 }}>
      <div className="page-head"><div><h1>Settings</h1><p>What this installation can do right now, and your display preferences.</p></div></div>
      <section className="card stack" aria-labelledby="cap-h">
        <h2 id="cap-h" style={{ margin: 0 }}>System status</h2>
        <table className="table"><tbody>{rows.map(([k, v, c]) => <tr key={k}><th scope="row" style={{ width: 200 }}>{k}</th><td><span className={`badge ${c}`} style={{ height: "auto", whiteSpace: "normal", padding: "2px 8px" }}>{v}</span></td></tr>)}</tbody></table>
        <p className="meta" style={{ margin: 0 }}>Mode: {caps?.mode === "demo" ? "Training (fictional scenario)" : "Public research"}{caps?.authenticated ? " · signed in as owner" : ""}.</p>
      </section>
      <div style={{ height: 16 }} />
      <section className="card stack" aria-labelledby="disp-h">
        <h2 id="disp-h" style={{ margin: 0 }}>Display</h2>
        <label className="field" style={{ maxWidth: 320 }}>Theme
          <select className="select" value={theme} onChange={(e) => applyTheme(e.target.value)}><option value="dark">Dark</option><option value="light">Light</option><option value="contrast">High contrast</option></select>
        </label>
        <label className="field" style={{ maxWidth: 320 }}>Motion
          <select className="select" value={motion} onChange={(e) => applyMotion(e.target.value)}><option value="system">Follow system setting</option><option value="off">Reduce motion</option><option value="on">Allow motion</option></select>
        </label>
        <label className="field" style={{ maxWidth: 320 }}>Time zone for display
          <select className="select" value={String(prefs.data?.preferences.timezone ?? tz)} onChange={(e) => savePref("timezone", e.target.value)}>{TZS.map((t) => <option key={t} value={t}>{t}</option>)}</select>
        </label>
        <p className="meta" style={{ margin: 0 }}>Theme and motion are stored in this browser only. Time zone is saved to the workspace.</p>
      </section>
      {caps?.synthetic && (
        <>
          <div style={{ height: 16 }} />
          <section className="card stack" aria-labelledby="demo-h">
            <h2 id="demo-h" style={{ margin: 0 }}>Training scenario</h2>
            <p className="muted" style={{ margin: 0 }}>Reset the Harbor County scenario to its starting state. This deletes training notebooks, notes, reports, alerts and searches. Public-research data is never touched.</p>
            {!resetConfirm ? (
              <button className="btn danger" style={{ width: "fit-content" }} onClick={() => setResetConfirm(true)}>Reset training scenario…</button>
            ) : (
              <div className="row">
                <button className="btn danger" onClick={async () => { try { await api("/api/demo/reset", { body: {} }); toast("Training scenario reset."); setResetConfirm(false); sessionStorage.clear(); await refreshCaps(); } catch (e) { toast((e as Error).message, "error"); } }}>Yes, delete training notes and reset</button>
                <button className="btn ghost" onClick={() => setResetConfirm(false)}>Cancel</button>
              </div>
            )}
          </section>
        </>
      )}
      <div style={{ height: 16 }} />
      <section className="card stack" aria-labelledby="priv-h">
        <h2 id="priv-h" style={{ margin: 0 }}>Privacy and limits</h2>
        <ul className="muted" style={{ margin: 0 }}>
          <li>Nexavryn researches public events and official statements. It does not look up, profile or track private people, and refuses requests that would.</li>
          <li>It is not approved for criminal-justice information, makes no compliance claim, and its reports are not certified evidence.</li>
          <li>Credentials for optional sources live only in server environment variables and are never shown here.</li>
          <li>Accounts are created by the owner from the server. There is no sign-up.</li>
        </ul>
      </section>
    </div>
  );
}
