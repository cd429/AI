"use client";
import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/components/hooks";
import { useApp } from "@/components/AppContext";
import { api } from "@/components/api";
import { fmtTime } from "@/components/format";
import { ErrorNote, Spinner } from "@/components/ui";
import { PERMS, PERM_LABEL, ROLES, ROLE_LABEL, type Perm, type Role } from "@/modules/governance/permissions";

type Settings = { requirePurpose: boolean; retention: { searchRunsDays: number; connectorRunsDays: number; unreferencedRecordsDays: number; auditDays: number } };
type Gov = { workspaceId: string; mode: string; role: Role; permissions: Perm[]; rolePermissions: Record<Role, Perm[]>; settings: Settings; members: { user_id: string; display_name: string; role: string }[] };
type Del = { id: string; target_type: string; target_id: string; target_label: string | null; reason: string; status: string; requested_by: string; requested_at: string; decided_by: string | null; decided_at: string | null; result: string | null };
type Aud = { id: number; created_at: string; actor: string; role: string | null; action: string; target_type: string | null; target_id: string | null; result: string; purpose: string | null; case_ref: string | null };

const TABS = ["Access", "Policy", "Deletions", "Audit log"] as const;

export function GovernancePage() {
  const { tz, toast } = useApp();
  const { data: g, error, loading, reload } = useApi<Gov>("/api/governance");
  const [tab, setTab] = useState<(typeof TABS)[number]>("Access");
  const can = (p: Perm) => !!g?.permissions.includes(p);
  if (loading && !g) return <div className="page"><Spinner label="Loading governance" /></div>;
  if (error) return <div className="page"><ErrorNote error={error} onRetry={reload} /></div>;
  if (!g) return null;
  return (
    <div className="page" style={{ maxWidth: 1200 }}>
      <div className="page-head">
        <div>
          <h1>Governance</h1>
          <p>Roles, documented purpose, retention, protected records, redaction, deletion and the audit trail for this workspace (tenant <span className="mono">{g.workspaceId}</span>). Data in one workspace is never visible from another.</p>
        </div>
      </div>
      <div className="row" role="tablist" aria-label="Governance sections" style={{ marginBottom: 14 }}>
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={`btn sm ${tab === t ? "primary" : ""}`} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {tab === "Access" && (
        <section className="stack">
          <p>Your role here: <strong>{ROLE_LABEL[g.role] ?? g.role}</strong>.</p>
          <div className="card" style={{ padding: 0, overflowX: "auto" }}>
            <table className="table gov-matrix">
              <caption className="sr-only">Role permission matrix</caption>
              <thead><tr><th scope="col">Permission</th>{ROLES.map((r) => <th key={r} scope="col" className={r === g.role ? "me" : ""}>{ROLE_LABEL[r]}</th>)}</tr></thead>
              <tbody>
                {PERMS.map((p) => <tr key={p}><th scope="row">{PERM_LABEL[p]}</th>{ROLES.map((r) => <td key={r} className={r === g.role ? "me" : ""}>{g.rolePermissions[r]?.includes(p) ? "●" : <span className="faint">—</span>}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
          <h2>Members</h2>
          <table className="table"><tbody>{g.members.map((m) => <tr key={m.user_id}><td>{m.display_name}</td><td className="mono">{m.user_id}</td><td>{ROLE_LABEL[m.role as Role] ?? m.role}</td></tr>)}</tbody></table>
          <p className="meta">Accounts are created by the server operator only; there is no self sign-up. Agency deployments use the separate architecture in docs/LAW_ENFORCEMENT_DEPLOYMENT_ARCHITECTURE.md.</p>
        </section>
      )}
      {tab === "Policy" && <PolicyTab g={g} canEdit={can("manage_settings")} onSaved={reload} />}
      {tab === "Deletions" && <DeletionsTab canApprove={can("approve_delete")} canView={can("request_delete") || can("approve_delete")} tz={tz} toast={toast} />}
      {tab === "Audit log" && (can("view_audit") ? <AuditTab tz={tz} /> : <p className="notice">Your role cannot view the audit log.</p>)}
    </div>
  );
}

function PolicyTab({ g, canEdit, onSaved }: { g: Gov; canEdit: boolean; onSaved: () => void }) {
  const { toast } = useApp();
  const [s, setS] = useState<Settings>(g.settings);
  const [busy, setBusy] = useState(false);
  const num = (k: keyof Settings["retention"], label: string, min: number, help: string) => (
    <label className="gov-field"><span>{label}</span><input className="input" type="number" min={min} max={3650} disabled={!canEdit} value={s.retention[k]} onChange={(e) => setS({ ...s, retention: { ...s.retention, [k]: Number(e.target.value) } })} /><span className="meta">{help}</span></label>
  );
  return (
    <section className="stack" style={{ maxWidth: 720 }}>
      <label className="row" style={{ gap: 10 }}><input type="checkbox" disabled={!canEdit} checked={s.requirePurpose} onChange={(e) => setS({ ...s, requirePurpose: e.target.checked })} /> Require a documented investigative purpose for every live search and lookup</label>
      <h2>Retention</h2>
      {num("searchRunsDays", "Search history (days)", 1, "Search runs not attached to a board are deleted after this.")}
      {num("connectorRunsDays", "Connector run logs (days)", 1, "Provider fetch logs.")}
      {num("unreferencedRecordsDays", "Unreferenced live records (days, 0 = keep)", 0, "Records not protected and not on a board, notebook or search result.")}
      {num("auditDays", "Audit log (days, minimum 365)", 365, "Audit entries are never deleted sooner than one year.")}
      {canEdit ? (
        <div className="row">
          <button className="btn primary" disabled={busy} onClick={async () => { setBusy(true); try { await api("/api/governance", { method: "PUT", body: s }); toast("Policy saved."); onSaved(); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); } }}>Save policy</button>
          <button className="btn" disabled={busy} onClick={async () => { if (!window.confirm("Apply the saved retention policy now? Data past its retention period is permanently deleted.")) return; setBusy(true); try { const r = await api<{ removed: Record<string, number> }>("/api/governance/retention", { body: {} }); toast(`Retention applied: ${Object.entries(r.removed).map(([k, v]) => `${v} ${k}`).join(", ")}.`); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); } }}>Apply retention now</button>
        </div>
      ) : <p className="meta">Your role can view but not change the policy.</p>}
    </section>
  );
}

function DeletionsTab({ canApprove, canView, tz, toast }: { canApprove: boolean; canView: boolean; tz: string; toast: (m: string, k?: "info" | "error") => void }) {
  const { data, error, reload } = useApi<Del[]>(canView ? "/api/governance/deletions" : null);
  if (!canView) return <p className="notice">Your role cannot view deletion requests.</p>;
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  const decide = async (d: Del, decision: "approve" | "reject") => {
    let confirm: string | undefined;
    if (decision === "approve") {
      const t = window.prompt(`Permanently delete ${d.target_type} “${d.target_label ?? d.target_id}”? This cannot be undone. Type DELETE to confirm.`);
      if (t !== "DELETE") return;
      confirm = t;
    }
    try { await api(`/api/governance/deletions/${d.id}`, { body: { decision, confirm } }); toast(decision === "approve" ? "Deleted." : "Request rejected."); reload(); } catch (e) { toast((e as Error).message, "error"); }
  };
  return (
    <section>
      <p className="meta">Deletion is two-step: anyone with the request permission files a reasoned request; an administrator approves (which permanently deletes) or rejects it. Both steps are audited.</p>
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="table">
          <thead><tr><th scope="col">Target</th><th scope="col">Reason</th><th scope="col">Requested</th><th scope="col">Status</th><th scope="col">Decision</th></tr></thead>
          <tbody>
            {(data ?? []).length === 0 && <tr><td colSpan={5} className="meta">No deletion requests.</td></tr>}
            {(data ?? []).map((d) => (
              <tr key={d.id}>
                <td><span className="mono">{d.target_type}</span> {d.target_type === "record" && d.status !== "executed" ? <Link href={`/records/${encodeURIComponent(d.target_id)}`}>{d.target_label ?? d.target_id}</Link> : d.target_label ?? d.target_id}</td>
                <td>{d.reason}</td>
                <td className="meta">{fmtTime(d.requested_at, tz)}<div>{d.requested_by}</div></td>
                <td><span className={`badge ${d.status === "pending" ? "warn" : d.status === "executed" ? "error" : ""}`}>{d.status}</span>{d.result && <div className="meta">{d.result}</div>}</td>
                <td>{d.status === "pending" && canApprove ? <span className="row"><button className="btn sm" onClick={() => decide(d, "approve")}>Approve &amp; delete</button><button className="btn sm ghost" onClick={() => decide(d, "reject")}>Reject</button></span> : d.decided_at ? <span className="meta">{d.decided_by} · {fmtTime(d.decided_at, tz)}</span> : <span className="meta">Awaiting administrator</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function AuditTab({ tz }: { tz: string }) {
  const [action, setAction] = useState("");
  const { data, error, loading, reload } = useApi<Aud[]>(`/api/governance/audit?limit=200${action ? `&action=${encodeURIComponent(action)}` : ""}`);
  return (
    <section>
      <div className="row" style={{ marginBottom: 10 }}>
        <label className="meta">Action starts with <select className="select" style={{ width: "auto" }} value={action} onChange={(e) => setAction(e.target.value)}>
          {["", "search", "record", "deletion", "source", "governance", "retention", "auth", "report", "board"].map((a) => <option key={a} value={a}>{a || "any"}</option>)}
        </select></label>
        <button className="btn sm ghost" onClick={reload}>Refresh</button>
      </div>
      {loading && !data && <Spinner />}
      {Boolean(error) && <ErrorNote error={error} onRetry={reload} />}
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="table audit-t">
          <thead><tr><th scope="col">Time</th><th scope="col">Actor / role</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Result</th><th scope="col">Purpose / case</th></tr></thead>
          <tbody>
            {(data ?? []).map((a) => (
              <tr key={a.id}>
                <td className="mono meta">{fmtTime(a.created_at, tz)}</td>
                <td className="meta">{a.actor}{a.role ? <div>{a.role}</div> : null}</td>
                <td className="mono">{a.action}</td>
                <td className="meta mono">{a.target_type ? `${a.target_type}:${a.target_id ?? ""}` : "—"}</td>
                <td className="meta">{a.result}</td>
                <td className="meta">{a.purpose ?? <span className="faint">—</span>}{a.case_ref ? <div className="mono">{a.case_ref}</div> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
