import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "Getting started" };

const STEPS: [string, string, string][] = [
  ["Look at the map", "Command shows the fictional Harbor County scenario: an advisory, a road closure with conflicting reports, a shelter notice and a park closure.", "/command"],
  ["Ask a question", "Try “What changed in Harbor County in the last 24 hours?” in Search. Check the plan, then run it.", "/search"],
  ["Compare sources", "Open the Seawall Road closure. Two syndicated copies count once; an official correction replaces the earlier estimate; a lane-open report disputes it.", "/command"],
  ["Open Vision", "Ask “What is confirmed, and what is still unknown?” and follow a citation back to its record.", "/vision?demo=1"],
  ["Keep and report", "Save records to a notebook, add a labeled note, draft a report, and export it as PDF or Markdown.", "/notebooks?new=1"],
  ["Watch and test failure", "Preview a watch rule in Alerts, then simulate a source outage in Sources to see partial results.", "/alerts"],
];

export default function StartPage() {
  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <div className="page-head"><div><h1>Getting started</h1><p>Six steps through the fictional training scenario. Nothing here is real, and every screen says so.</p></div></div>
      <ol className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {STEPS.map(([t, d, href], i) => (
          <li key={t} className="card row" style={{ alignItems: "flex-start", gap: 14 }}>
            <span className="badge" style={{ minWidth: 30, justifyContent: "center" }} aria-hidden>{i + 1}</span>
            <div style={{ flex: 1 }}><h2 style={{ margin: "0 0 4px", fontSize: 16 }}>{t}</h2><p className="muted" style={{ margin: 0 }}>{d}</p></div>
            <Link className="btn sm" href={href}>Go</Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
