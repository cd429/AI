"use client";
import Link from "next/link";
import { useApi } from "@/components/hooks";
import { rel } from "@/components/format";
import { ErrorNote, Spinner } from "@/components/ui";

type Summary = { total: number; located: number; byType: { key: string; n: number }[]; byState: { key: string; n: number }[]; byPrecision: { key: string; n: number }[] };
type Src = { manifest: { id: string; name: string; tier: string }; state: string; inMode: boolean; config: { lastSuccessAt: string | null; itemCount: number } | null };

function Bars({ title, rows, unit, describe }: { title: string; rows: { key: string; n: number }[]; unit: string; describe: string }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <section className="card stack" aria-labelledby={`h-${title}`}>
      <h2 id={`h-${title}`} style={{ margin: 0, fontSize: 16 }}>{title}</h2>
      <p className="meta" style={{ margin: 0 }}>{describe}</p>
      {!rows.length && <p className="meta">No data.</p>}
      <table className="table">
        <caption className="sr-only">{title}</caption>
        <thead className="sr-only"><tr><th>Category</th><th>{unit}</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" style={{ width: 150, fontWeight: 500, color: "var(--text-2)" }}>{r.key.replace(/-/g, " ")}</th>
              <td><div className="row" style={{ flexWrap: "nowrap" }}><div style={{ height: 14, width: `${(r.n / max) * 100}%`, minWidth: 3, background: "var(--cyan)", borderRadius: 3 }} aria-hidden /><span className="mono">{r.n}</span></div></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function ExplorePage() {
  const s = useApi<Summary>("/api/geo/summary");
  const src = useApi<Src[]>("/api/sources");
  return (
    <div className="page">
      <div className="page-head"><div><h1>Explore</h1><p>The shape of what&apos;s in this workspace. Counts are canonical events unless stated; syndicated copies are not double-counted.</p></div></div>
      {s.loading && !s.data && <Spinner />}
      {Boolean(s.error) && <ErrorNote error={s.error} onRetry={s.reload} />}
      {s.data && (
        <>
          <p className="muted">{s.data.total} events · {s.data.located} with a map location · {s.data.total - s.data.located} without. <Link href="/dashboard">Open the map</Link></p>
          <div className="grid3">
            <Bars title="By category" rows={s.data.byType} unit="Events" describe="Event type assigned when records were grouped." />
            <Bars title="By evidence state" rows={s.data.byState} unit="Events" describe="Corroborated needs two independent source families." />
            <Bars title="By location precision" rows={s.data.byPrecision} unit="Events" describe="Only point locations get a pin; areas are shaded." />
          </div>
        </>
      )}
      <div style={{ height: 16 }} />
      {src.data && (
        <section className="card" style={{ padding: 0 }} aria-labelledby="fresh-h">
          <h2 id="fresh-h" style={{ padding: "14px 14px 0", fontSize: 16 }}>Source freshness</h2>
          <table className="table">
            <thead><tr><th>Source</th><th>State</th><th>Last success</th><th>Items</th></tr></thead>
            <tbody>{src.data.filter((x) => x.inMode && (x.manifest.tier === "fixture" || x.config?.lastSuccessAt)).map((x) => <tr key={x.manifest.id}><td>{x.manifest.name}</td><td>{x.state}</td><td className="meta">{rel(x.config?.lastSuccessAt)}</td><td className="mono">{x.config?.itemCount ?? 0}</td></tr>)}</tbody>
          </table>
          <p className="meta" style={{ padding: "0 14px 14px" }}>Sources that have never been fetched are listed on the <Link href="/sources">Sources</Link> page.</p>
        </section>
      )}
    </div>
  );
}
