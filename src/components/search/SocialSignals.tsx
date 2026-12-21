"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import { useApp } from "../AppContext";
import { api } from "../api";
import { useApi } from "../hooks";
import { fmtTime } from "../format";
import { safeHref } from "../Evidence";
import { useSearchMachine } from "./machine";
import { coverageSummary } from "./coverage-status";

type SourceRow = { manifest: { id: string; name: string; family: string; category: string; description: string; cannot: string; docsUrl: string | null; runnable: boolean; capabilities: { history: string } }; inMode: boolean; state: string; config: { lastSuccessAt: string | null; lastAttemptAt: string | null } | null };

const CONNECTED = new Set(["Current", "Recent", "Stale", "Degraded", "Awaiting first fetch", "Current (fixture)", "Cached (simulated outage)"]);

/** Social Signals: public-topic community posts from platforms that are actually connected, with every other platform's real state. */
export function SocialSignals() {
  const { tz, caps, toast } = useApp();
  const router = useRouter();
  const m = useSearchMachine();
  const sources = useApi<SourceRow[]>("/api/sources", [caps?.mode]);
  const [text, setText] = useState("");
  const [platform, setPlatform] = useState<string | null>(null);
  const community = useMemo(() => (sources.data ?? []).filter((s) => s.manifest.category === "community" && s.inMode), [sources.data]);
  const connected = community.filter((s) => CONNECTED.has(s.state));
  const hits = m.s.hits.filter((h) => h.source_type === "community" && (!platform || h.source_id === platform));
  const n = m.s.run ? coverageSummary(m.s.run.coverage.filter((c) => community.some((s) => s.manifest.id === c.source_id))) : null;

  const go = async (q: string) => {
    if (!q.trim()) return;
    const p = await m.plan(q, { mode: "community" });
    if (p && p.intent !== "restricted" && !p.clarification) await m.run(p, "newest");
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); void go(text); }} aria-labelledby="ss-h">
        <div className="row">
          <h2 id="ss-h" style={{ margin: 0, fontSize: 18 }}>Social Signals</h2>
          <span className="meta">Public posts about a public topic or event. Posts are leads, never confirmation.</span>
        </div>
        <div className="row">
          <input className="input" style={{ flex: 1 }} value={text} onChange={(e) => setText(e.target.value)} placeholder={caps?.synthetic ? "e.g. Seawall Road flooding" : "A public topic, e.g. flooding, wildfire, transit strike"} aria-label="Public topic" maxLength={300} />
          <button className="btn primary" disabled={!text.trim() || m.s.phase === "planning" || m.s.phase === "running" || !connected.length}>Search posts</button>
        </div>
        <p className="meta" style={{ margin: 0 }}>Searches public topics only. It won&apos;t look up, profile or follow a person, and it keeps no account profiles.</p>
      </form>

      <section aria-labelledby="plat-h">
        <h3 id="plat-h" className="meta" style={{ margin: "0 0 8px" }}>Platforms ({connected.length} connected of {community.length})</h3>
        <div className="plat-grid">
          {community.map((s) => {
            const on = CONNECTED.has(s.state);
            return (
              <button key={s.manifest.id} type="button" className={`plat${on ? " on" : ""}`} aria-pressed={platform === s.manifest.id} disabled={!on} onClick={() => setPlatform(platform === s.manifest.id ? null : s.manifest.id)} title={on ? "Filter results to this platform" : s.manifest.cannot}>
                <span className="item-title">{s.manifest.family}</span>
                <span className={`badge ${on ? "ok" : s.state === "Unsupported" ? "" : "warn"}`}>{on ? "Connected" : s.state}</span>
                <span className="meta">{on ? `${s.manifest.capabilities.history}. Last success ${fmtTime(s.config?.lastSuccessAt ?? null, tz)}` : s.manifest.cannot}</span>
              </button>
            );
          })}
        </div>
        {!sources.loading && !connected.length && (
          <div className="notice warn" style={{ marginTop: 10 }}>
            <strong>No authorized community connector is connected.</strong> That is different from “no posts found”: nothing was searched. <Link href="/sources">Connect an eligible platform</Link>
            {text.trim() && <> or <a href={`https://duckduckgo.com/?q=${encodeURIComponent(text.trim())}`} target="_blank" rel="noopener noreferrer">open this topic in your own browser</a> (not ingested)</>}.
          </div>
        )}
      </section>

      {m.s.error && <div className="notice err" role="alert">{m.s.error}</div>}
      {m.s.phase === "refused" && <div className="notice err" role="alert"><strong>Not something NEXAVRYN does.</strong> Social Signals searches public topics, not people.</div>}
      {m.s.plan?.clarification && <div className="notice">{m.s.plan.clarification}</div>}

      {m.s.run && (
        <section className="stack" aria-labelledby="ssr-h" style={{ gap: 8 }}>
          <div className="row">
            <h3 id="ssr-h" style={{ margin: 0 }}>Posts</h3>
            <span className="meta" role="status">
              {m.s.phase === "running" ? "Checking platforms…" : `${hits.length} public posts`} · {n?.checked ?? 0} platform(s) checked{n?.failed ? `, ${n.failed} failed` : ""}
            </span>
            <span className="spacer" />
            <button className="btn sm" disabled={!hits.length || m.s.phase === "running"} onClick={async () => { try { const b = await api<{ board: { id: string } }>("/api/boards", { body: { runId: m.s.run!.id } }); router.push(`/board/${b.board.id}`); } catch (e) { toast((e as Error).message, "error"); } }}>Open as board</button>
          </div>
          {m.s.phase !== "running" && !hits.length && (
            <div className="notice">{(n?.checked ?? 0) === 0 ? "No platforms were checked, so this is not a “no posts” answer." : "No public posts matched on the checked platforms. Platforms not checked were not searched."}</div>
          )}
          <ul className="list card" style={{ padding: 0 }}>
            {hits.map((h) => {
              const href = safeHref(h.canonical_url);
              return (
                <li key={h.id} className="item" style={{ cursor: "default" }}>
                  <span className="row meta" style={{ gap: 6 }}><span className="badge warn">unverified lead</span>{h.publisher} · {fmtTime(h.published_at, tz)}{h.synthetic ? " · fictional" : ""}</span>
                  <span>{h.excerpt ?? h.title}</span>
                  {Array.isArray(h.why) && h.why.length > 0 && <span className="meta">Why: {h.why.join(" · ")}</span>}
                  {href && <a className="meta" href={href} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} aria-hidden /> Open original post</a>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
