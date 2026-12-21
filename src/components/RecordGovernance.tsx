"use client";
import { useState } from "react";
import { useApi } from "./hooks";
import { useApp } from "./AppContext";
import { api } from "./api";
import { fmtTime } from "./format";

type Gov = { role: string; permissions: string[] };
type Red = { field: string; reason: string; created_by: string; created_at: string };

/** Protected-record, redaction and deletion controls for one record. Each action requires a reason and is audited. */
export function RecordGovernance({ id, isProtected, protectedReason, redactions, onChange }: { id: string; isProtected: boolean; protectedReason: string | null; redactions: Red[]; onChange: () => void }) {
  const { tz, toast } = useApp();
  const { data: g } = useApi<Gov>("/api/governance");
  const [reason, setReason] = useState("");
  const [field, setField] = useState("excerpt");
  const [busy, setBusy] = useState(false);
  const has = (p: string) => !!g?.permissions.includes(p);
  const go = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try { await fn(); toast(msg); setReason(""); onChange(); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  if (!g) return null;
  return (
    <section className="card gov-card" style={{ marginTop: 20 }} aria-labelledby="gov-h">
      <h2 id="gov-h">Record controls</h2>
      <p className="meta">Your role: <strong>{g.role}</strong>. Every action below needs a reason and is written to the audit log with your documented purpose.</p>
      <div className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <span className={`badge ${isProtected ? "warn" : ""}`}>{isProtected ? `Protected · ${protectedReason ?? ""}` : "Not protected"}</span>
        {redactions.map((r) => <span key={`${r.field}${r.created_at}`} className="badge" title={`${r.reason} · ${fmtTime(r.created_at, tz)}`}>Redacted: {r.field}</span>)}
      </div>
      <label className="meta" style={{ display: "grid", gap: 4, maxWidth: 520 }}>Reason (required)<input className="input" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Contains personal data not needed for this inquiry" /></label>
      <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        {has("protect") && (
          <button className="btn sm" disabled={busy || (!isProtected && reason.trim().length < 3)} onClick={() => go(() => api(`/api/records/${encodeURIComponent(id)}/protect`, { body: { protected: !isProtected, reason } }), isProtected ? "Protection removed." : "Record protected.")}>
            {isProtected ? "Remove protection" : "Mark protected"}
          </button>
        )}
        {has("redact") && (
          <span className="row" style={{ gap: 6 }}>
            <select className="select" style={{ width: "auto" }} value={field} onChange={(e) => setField(e.target.value)} aria-label="Field to redact">
              {["excerpt", "title", "location_label", "publisher", "canonical_url"].map((f) => <option key={f} value={f}>{f.replace("_", " ")}</option>)}
            </select>
            <button className="btn sm" disabled={busy || reason.trim().length < 3} onClick={() => { if (window.confirm(`Permanently redact the ${field} of this record? The original value is not kept.`)) void go(() => api(`/api/records/${encodeURIComponent(id)}/redact`, { body: { field, reason } }), "Field redacted."); }}>Redact field</button>
          </span>
        )}
        {has("request_delete") && (
          <button className="btn sm ghost" disabled={busy || reason.trim().length < 3} onClick={() => go(() => api(`/api/governance/deletions`, { body: { targetType: "record", targetId: id, reason } }), "Deletion requested. An administrator must approve it on the Governance page.")}>Request deletion</button>
        )}
        {!has("protect") && !has("redact") && !has("request_delete") && <span className="meta">Your role has no record controls.</span>}
      </div>
    </section>
  );
}
