"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useApi } from "@/components/hooks";
import { useApp } from "@/components/AppContext";
import { api } from "@/components/api";
import { fmtTime } from "@/components/format";
import { ErrorNote, Spinner } from "@/components/ui";

type NB = { id: string; title: string; purpose: string; status: string; updated_at: string; items: number; notes: number; open_tasks: number };

export function NotebooksPage() {
  const { tz, caps } = useApp();
  const router = useRouter();
  const params = useSearchParams();
  const { data, error, loading, reload } = useApi<NB[]>("/api/notebooks");
  const [open, setOpen] = useState(params.get("new") === "1");
  const [f, setF] = useState({ title: "", purpose: "", scopeNote: "", ent: false, sens: false });
  const [err, setErr] = useState<string | null>(null);
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const r = await api<{ id: string }>("/api/notebooks", { body: { title: f.title, purpose: f.purpose, scopeNote: f.scopeNote || undefined, entitlementAck: f.ent, nonSensitiveAck: f.sens } });
      router.push(`/notebooks/${r.id}`);
    } catch (x) {
      setErr((x as Error).message);
    }
  };
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Notebooks</h1><p>Your own working space: selected source records, notes with clear labels, uploads and review tasks.</p></div>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setOpen(true)}>New notebook</button>
      </div>
      {open && (
        <form className="card stack" onSubmit={create} style={{ marginBottom: 16 }} aria-labelledby="nb-new">
          <h2 id="nb-new">New notebook</h2>
          <label className="field">Title<input className="input" required maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <label className="field">Purpose (what question this notebook answers)<textarea className="textarea" required minLength={10} maxLength={1000} value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} /></label>
          <label className="field">Scope note (optional)<input className="input" maxLength={1000} value={f.scopeNote} onChange={(e) => setF({ ...f, scopeNote: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={f.ent} onChange={(e) => setF({ ...f, ent: e.target.checked })} required /> I&apos;m entitled to use any material I add here, and I&apos;ll only upload documents I&apos;m allowed to analyze.</label>
          <label className="check"><input type="checkbox" checked={f.sens} onChange={(e) => setF({ ...f, sens: e.target.checked })} required /> This notebook won&apos;t hold criminal-justice, medical, or other regulated records. Meridian is not approved for them.</label>
          {err && <div className="notice err" role="alert">{err}</div>}
          <div className="row"><button className="btn primary" disabled={!f.ent || !f.sens}>Create notebook</button><button type="button" className="btn ghost" onClick={() => setOpen(false)}>Cancel</button></div>
        </form>
      )}
      {loading && !data && <Spinner />}
      {Boolean(error) && <ErrorNote error={error} onRetry={reload} />}
      {data && !data.length && !open && <div className="card empty">No notebooks yet. {caps?.synthetic ? "Create one to collect the Harbor County records you want to keep." : "Create one to keep the records you're following."}</div>}
      <div className="grid2">
        {data?.map((n) => (
          <Link key={n.id} href={`/notebooks/${n.id}`} className="card stack" style={{ textDecoration: "none", color: "inherit", gap: 6 }}>
            <div className="row"><strong style={{ fontSize: 16 }}>{n.title}</strong><span className="spacer" />{n.status === "archived" && <span className="badge">Archived</span>}</div>
            <span className="muted" style={{ fontSize: 14 }}>{n.purpose}</span>
            <span className="meta">{n.items} items · {n.notes} notes · {n.open_tasks} open tasks · updated {fmtTime(n.updated_at, tz)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
