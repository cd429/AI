import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "Help" };

const KEYS: [string, string][] = [
  ["Ctrl/⌘ K", "Command palette"], ["/", "Focus search"], ["G then C", "Command"], ["G then S", "Search"], ["G then V", "Vision"], ["G then N", "Notebooks"], ["G then R", "Reports"], ["G then O", "Sources"], ["G then E", "Explore"], ["G then T", "Timeline"], ["G then G", "Graph"], ["G then A", "Alerts"], ["?", "This page"], ["Shift+F10 or Menu key", "Actions for the focused map or list item"], ["Esc", "Close the topmost menu or panel"], ["Arrow keys", "Pan the focused map; move within menus"],
];
const TERMS: [string, string][] = [
  ["Reported", "A source says it. Nobody independent has confirmed it yet."],
  ["Corroborated", "At least two independent source families support it. Syndicated copies of one article count once."],
  ["Disputed", "Sources disagree on something that matters, such as whether a road is open."],
  ["Unverified lead", "Something worth checking, often a community post. Unverified does not mean false."],
  ["Corrected / superseded", "A later record replaced an earlier one. Both stay visible so you can see what changed."],
  ["Retracted", "The publisher withdrew it. It is kept for the record but never counted as support."],
  ["Independent source", "A different organization, not a copy or rewrite of the same report."],
  ["Approximate / region-only", "The source gives an area, not a point. Nexavryn shades the area instead of placing a false pin."],
  ["Cached / stale", "Stored from an earlier fetch. The time it was retrieved is always shown."],
  ["Not searched", "A source that was outside the search. No result there proves nothing."],
  ["Training", "The fictional Harbor County scenario. Every record is made up and labeled."],
];

export default function HelpPage() {
  return (
    <div className="page" style={{ maxWidth: 900 }}>
      <div className="page-head"><div><h1>Help</h1><p>How to use Nexavryn and what its labels mean.</p></div></div>
      <section className="card stack" aria-labelledby="flow-h">
        <h2 id="flow-h" style={{ margin: 0 }}>A typical session</h2>
        <ol style={{ margin: 0 }}>
          <li><Link href="/command">Command</Link> shows events on the map and in the Developments list. Select one to see its evidence.</li>
          <li><Link href="/search">Search</Link> turns a question into a plan you can check before running. Results list which sources were and weren&apos;t searched.</li>
          <li><Link href="/vision">Vision</Link> lays the answer, evidence, map and timeline around one question.</li>
          <li>Save what matters into a <Link href="/notebooks">notebook</Link>, add labeled notes, then draft a <Link href="/reports">report</Link> and export it.</li>
          <li><Link href="/alerts">Alerts</Link> watch a topic or area and notify you inside the app only.</li>
        </ol>
      </section>
      <div style={{ height: 16 }} />
      <section className="card" aria-labelledby="keys-h">
        <h2 id="keys-h">Keyboard shortcuts</h2>
        <table className="table"><tbody>{KEYS.map(([k, v]) => <tr key={k}><th scope="row" style={{ width: 220 }}><span className="kbd">{k}</span></th><td>{v}</td></tr>)}</tbody></table>
      </section>
      <div style={{ height: 16 }} />
      <section className="card" aria-labelledby="terms-h">
        <h2 id="terms-h">What the labels mean</h2>
        <dl style={{ margin: 0 }}>{TERMS.map(([t, d]) => <div key={t} style={{ padding: "8px 0", borderBottom: "1px solid var(--sep)" }}><dt style={{ fontWeight: 650 }}>{t}</dt><dd style={{ margin: 0 }} className="muted">{d}</dd></div>)}</dl>
      </section>
      <div style={{ height: 16 }} />
      <section className="card stack" aria-labelledby="lim-h">
        <h2 id="lim-h" style={{ margin: 0 }}>What Nexavryn will not do</h2>
        <p className="muted" style={{ margin: 0 }}>Find, identify, profile or follow private people; recognize faces or voices; read private groups or anything behind a login or paywall; claim agency approval, compliance or evidentiary status. Requests like that are declined with a short explanation and a public alternative.</p>
      </section>
    </div>
  );
}
