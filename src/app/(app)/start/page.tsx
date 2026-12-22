import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "Getting started" };

const STEPS: [string, string, string][] = [
  ["Ask the terminal", "Type a public question such as “earthquakes this week” or “NWS flood warnings in Florida”. Results come from live official sources and say which sources were searched.", "/terminal"],
  ["Look up an exact identifier", "Enter a CVE, LEI, DOI, FDA recall number, Federal Register document number or a domain name. It is resolved live at the issuing registry.", "/terminal"],
  ["Open the Dashboard", "See live events from USGS, NWS, GDACS, EONET and others on the map, with source links and retrieval times.", "/dashboard"],
  ["Pin to a board", "Pin records to an investigation board, arrange them, and compare sources side by side.", "/board"],
  ["Draft a report", "Generate a cited briefing from what you pinned and export it as PDF or Markdown.", "/reports"],
  ["Check the sources", "Data Sources shows every provider's real status, last retrieval and limits. Run all sources now pulls fresh data.", "/sources"],
];

export default function StartPage() {
  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <div className="page-head"><div><h1>Getting started</h1><p>Six steps through NEXAVRYN with live public sources.</p></div></div>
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
