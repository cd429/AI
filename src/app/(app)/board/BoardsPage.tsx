"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/AppContext";
import { api } from "@/components/api";
import { useApi } from "@/components/hooks";
import { fmtTime } from "@/components/format";
import { ErrorNote, Spinner } from "@/components/ui";

type B = { id: string; title: string; question: string | null; records: number; events: number; updated_at: string; run_id: string | null };
type RunRow = { id: string; text: string; status: string; hit_count: number; created_at: string };

export function BoardsPage() {
  const { tz, toast, caps, setMode } = useApp();
  const router = useRouter();
  const boards = useApi<B[]>("/api/boards", [caps?.mode]);
  const runs = useApi<RunRow[]>("/api/search/runs", [caps?.mode]);
  const [busy, setBusy] = useState<string | null>(null);
  const create = async (runId: string | null, title?: string) => {
    setBusy(runId ?? "blank");
    try {
      const b = await api<{ board: { id: string } }>("/api/boards", { body: { runId, ...(title ? { title } : {}) } });
      router.push(`/board/${b.board.id}`);
    } catch (e) {
      toast((e as Error).message, "error");
      setBusy(null);
    }
  };
  const recent = (runs.data ?? []).filter((r) => r.hit_count > 0).slice(0, 6);
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Investigation boards</h1>
          <p>An evidence wall built from a search: the question in the middle, the sources around it, every link labeled with what supports it.</p>
        </div>
      </div>
      <section className="card stack" aria-labelledby="new-h">
        <h2 id="new-h" style={{ margin: 0, fontSize: 16 }}>Start a board</h2>
        {runs.loading ? <Spinner /> : recent.length ? (
          <ul className="list">
            {recent.map((r) => (
              <li key={r.id} className="row" style={{ padding: "8px 0", borderBottom: "1px solid var(--sep)" }}>
                <div style={{ flex: 1, minWidth: 0 }}><div className="item-title">{r.text}</div><div className="meta">{r.hit_count} results · {fmtTime(r.created_at, tz)}</div></div>
                <button className="btn sm primary" disabled={!!busy} onClick={() => create(r.id)}>{busy === r.id ? "Building…" : "Build board"}</button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="meta" style={{ margin: 0 }}>No searches with results yet in this workspace. <Link href="/search">Run a search</Link> first, then build a board from it.</p>
        )}
        <div className="row" style={{ flexWrap: "wrap" }}>
          <Link className="btn sm" href="/search">New search</Link>
          {!caps?.synthetic && caps?.trainingAvailable && <button className="btn sm ghost" onClick={async () => { await setMode("demo"); toast("Switched to the fictional training exercise."); }}>Try the fictional exercise</button>}
        </div>
      </section>
      <div style={{ height: 16 }} />
      <section aria-labelledby="saved-h">
        <h2 id="saved-h" style={{ fontSize: 16 }}>Saved boards</h2>
        {boards.error ? <ErrorNote error={boards.error} onRetry={boards.reload} /> : boards.loading ? <Spinner /> : boards.data?.length ? (
          <ul className="list card" style={{ padding: 0 }}>
            {boards.data.map((b) => (
              <li key={b.id}><Link className="item" href={`/board/${b.id}`} style={{ textDecoration: "none" }}><span className="item-title">{b.title}</span><span className="meta">{b.records} records · {b.events} events · updated {fmtTime(b.updated_at, tz)}</span></Link></li>
            ))}
          </ul>
        ) : <p className="meta">No boards yet.</p>}
      </section>
    </div>
  );
}
