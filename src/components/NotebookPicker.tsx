"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "./api";
import { useApp } from "./AppContext";

/** Dialog: add records to one of the caller's notebooks. */
export function NotebookPicker({ recordIds, onClose }: { recordIds: string[]; onClose: () => void }) {
  const { toast } = useApp();
  const [nbs, setNbs] = useState<{ id: string; title: string; archived_at: string | null }[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<{ id: string; title: string; status: string }[]>("/api/notebooks").then((r) => setNbs(r.filter((n) => n.status !== "archived").map((n) => ({ id: n.id, title: n.title, archived_at: null }))), (e) => setErr(e.message));
  }, []);
  const add = async (id: string, title: string) => {
    try {
      const r = await api<{ added: number; rejected: number }>(`/api/notebooks/${id}/items`, { body: { recordIds } });
      toast(`Added ${r.added} item(s) to “${title}”${r.rejected ? ` (${r.rejected} not allowed)` : ""}.`);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="nbp-title">
        <div className="dialog-head">
          <h2 id="nbp-title" style={{ margin: 0 }}>Add {recordIds.length} record(s) to a notebook</h2>
          <span className="spacer" />
          <button className="btn ghost sm" onClick={onClose} autoFocus>Close</button>
        </div>
        <div className="dialog-body stack">
          {err && <div className="notice err" role="alert">{err}</div>}
          {!nbs && !err && <p className="meta">Loading notebooks…</p>}
          {nbs && !nbs.length && (
            <p>
              No notebooks yet. <Link href="/notebooks?new=1">Create one</Link> first; notebooks need a stated purpose.
            </p>
          )}
          {nbs?.map((n) => (
            <button key={n.id} className="btn" style={{ justifyContent: "flex-start" }} onClick={() => add(n.id, n.title)}>
              {n.title}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
