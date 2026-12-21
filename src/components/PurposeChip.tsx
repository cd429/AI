"use client";
import { useEffect, useState } from "react";
import { getPurpose, setPurpose } from "./api";

/** Documented investigative purpose + case reference, sent with every request and written to the audit log. */
export function PurposeChip() {
  const [open, setOpen] = useState(false);
  const [p, setP] = useState({ purpose: "", caseRef: "" });
  const [draft, setDraft] = useState({ purpose: "", caseRef: "" });
  useEffect(() => {
    const load = () => setP(getPurpose());
    load();
    const need = () => { setDraft(getPurpose()); setOpen(true); };
    window.addEventListener("nexavryn:purpose", load);
    window.addEventListener("nexavryn:purpose-required", need);
    return () => { window.removeEventListener("nexavryn:purpose", load); window.removeEventListener("nexavryn:purpose-required", need); };
  }, []);
  return (
    <span className="purpose-wrap">
      <button type="button" className={`badge ${p.purpose ? "" : "warn"}`} onClick={() => { setDraft(p); setOpen((o) => !o); }} aria-expanded={open} title="Investigative purpose recorded with every search and in the audit log">
        {p.purpose ? <>PURPOSE · {p.purpose.slice(0, 28)}{p.purpose.length > 28 ? "…" : ""}{p.caseRef ? ` · ${p.caseRef}` : ""}</> : "Set purpose"}
      </button>
      {open && (
        <form className="purpose-pop" onSubmit={(e) => { e.preventDefault(); setPurpose(draft.purpose, draft.caseRef); setOpen(false); }}>
          <label>Investigative purpose<input className="input" required minLength={3} maxLength={300} value={draft.purpose} onChange={(e) => setDraft({ ...draft, purpose: e.target.value })} placeholder="e.g. Vendor due diligence for contract 24-118" autoFocus /></label>
          <label>Case / reference (optional)<input className="input" maxLength={80} value={draft.caseRef} onChange={(e) => setDraft({ ...draft, caseRef: e.target.value })} placeholder="e.g. CASE-2026-0142" /></label>
          <p className="meta">Sent with every search and lookup in this browser session and recorded in the audit log.</p>
          <div className="row"><button className="btn sm primary" type="submit">Save</button>{p.purpose && <button type="button" className="btn sm ghost" onClick={() => { setPurpose("", ""); setOpen(false); }}>Clear</button>}<button type="button" className="btn sm ghost" onClick={() => setOpen(false)}>Cancel</button></div>
        </form>
      )}
    </span>
  );
}
