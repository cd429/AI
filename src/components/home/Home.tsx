"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Logo } from "../Logo";
import { drawGlobe, readColors, rewindLand, type Land } from "./globe";

const STEPS = [
  {
    id: "discover",
    name: "Discover",
    title: "Start with a question, not a feed",
    body: "“What changed in Harbor County in the last 24 hours?” Nexavryn turns it into a plan you can read: the place, the time window relative to the scenario clock, and which of the nine fictional sources it will search.",
    facts: ["13 fixture records across 9 fictional sources", "1 source (Harbor Radio) is set up to fail, so you can see partial results"],
  },
  {
    id: "correlate",
    name: "Correlate",
    title: "Group what belongs together, and only that",
    body: "The official closure notice, two copies of one syndicated news story, an independent report and a community post all land near Seawall Road. The two copies count as one source. An arts-grant story about a “flood of applications” matches the keyword and stays out.",
    facts: ["Thick ring: official source", "Dashed ring: unverified lead, approximate place", "Shaded area: the advisory's stated extent, not a pin"],
  },
  {
    id: "verify",
    name: "Verify",
    title: "Compare the claims side by side",
    body: "The Transport Office first estimated a 6 PM reopening, then corrected it: closed until at least 6 AM Monday. A Bayside Courier report says one lane opened. Nexavryn shows the correction, keeps the history, and marks the lane question as disputed.",
    facts: ["Occurred 9:45 AM; first reported 10:20 AM; corrected 4:45 PM (EST)", "The community post has no exact time and stays unverified"],
  },
  {
    id: "brief",
    name: "Brief",
    title: "Write it up with every claim cited",
    body: "The draft briefing separates what is known, what is disputed and what is missing, cites each line, states which sources were not searched, and exports to PDF or Markdown labeled “Training • Fictional”.",
    facts: ["Known: Seawall Road closed between Pier St and Lantern Ave", "Disputed: whether one lane reopened", "Gap: no official reopening time yet"],
  },
];

function useLand() {
  const [land, setLand] = useState<Land | null>(null);
  useEffect(() => {
    fetch("/geo/land-110m.geojson").then((r) => r.json()).then((d: Land) => setLand(rewindLand(d)), () => setLand(null));
  }, []);
  return land;
}

function useReduced() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const f = () => setR(mq.matches || document.documentElement.dataset.motion === "off");
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return [r, setR] as const;
}

function Frame({ land, p, height = 260, className }: { land: Land | null; p: number; height?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = c.clientWidth, h = c.clientHeight;
    c.width = w * dpr;
    c.height = h * dpr;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawGlobe(ctx, land, p, w, h, readColors());
  }, [land, p]);
  return <canvas ref={ref} className={className} style={{ width: "100%", height, display: "block", borderRadius: 12 }} aria-hidden />;
}

export function Home() {
  const land = useLand();
  const [reduced, setReduced] = useReduced();
  const stage = useRef<HTMLCanvasElement>(null);
  const story = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const raf = useRef<number | null>(null);

  // One normalized scroll progress drives camera and step; rAF only when scroll changes.
  useEffect(() => {
    if (reduced) return;
    const onScroll = () => {
      if (raf.current) return;
      raf.current = requestAnimationFrame(() => {
        raf.current = null;
        const el = story.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const total = r.height - window.innerHeight;
        const p = Math.max(0, Math.min(1, -r.top / Math.max(total, 1))) * 4;
        setProgress(p);
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [reduced]);

  useEffect(() => {
    if (reduced) return;
    const c = stage.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawGlobe(ctx, land, progress, w, h, readColors(), { offsetX: w > 900 ? -w * 0.18 : 0 });
  }, [progress, land, reduced]);

  const step = Math.min(3, Math.floor(progress));
  return (
    <div className="home">
      <a href="#story" className="skip-link">Skip to the demonstration</a>
      <header className="home-nav">
        <Link href="/" className="brand" style={{ width: "auto" }} aria-label="Nexavryn home"><Logo size={28} /><span className="brand-word">NEXAVRYN</span></Link>
        <span className="spacer" />
        <button className="btn ghost sm" onClick={() => { const off = !reduced; setReduced(off); try { if (off) { localStorage.setItem("meridian.motion", "off"); document.documentElement.dataset.motion = "off"; } else { localStorage.removeItem("meridian.motion"); delete document.documentElement.dataset.motion; } } catch {} }} aria-pressed={reduced}>{reduced ? "Motion off" : "Pause motion"}</button>
        <Link className="btn ghost" href="/help">Help</Link>
        <Link className="btn primary" href="/terminal">Launch workspace</Link>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-globe" aria-hidden><Frame land={land} p={0.12} height={760} /></div>
        <div className="hero-inner">
          <span className="badge training" style={{ marginBottom: 18 }}>Demonstration uses a fictional county</span>
          <h1 id="hero-title">Ask. Map. Verify.</h1>
          <p className="lead">Nexavryn is a research workspace for public events. It shows what each source says, which reports are independent, what was corrected, and what is still unknown, with a citation behind every line.</p>
          <div className="row" style={{ justifyContent: "center" }}>
            <Link className="btn primary lg" href="/terminal">Launch workspace</Link>
            <a className="btn lg" href="#story">Explore the demonstration</a>
          </div>
        </div>
      </section>

      {reduced ? (
        <section id="story" className="static-story" aria-label="Demonstration">
          {STEPS.map((s, i) => (
            <article key={s.id} id={s.id} className="card grid2" style={{ alignItems: "center" }}>
              <Frame land={land} p={i === 0 ? 0.9 : i === 1 ? 2 : i === 2 ? 2.6 : 3.6} height={240} />
              <div className="stack" style={{ gap: 8 }}>
                <span className="meta">{i + 1} · {s.name}</span>
                <h2 style={{ margin: 0 }}>{s.title}</h2>
                <p className="muted" style={{ margin: 0 }}>{s.body}</p>
                <ul className="meta" style={{ margin: 0 }}>{s.facts.map((f) => <li key={f}>{f}</li>)}</ul>
              </div>
            </article>
          ))}
          <Cta />
        </section>
      ) : (
        <section id="story" className="story" ref={story} aria-label="Demonstration" style={{ height: "500vh" }}>
          <nav className="story-progress float" aria-label="Demonstration steps" style={{ opacity: progress > 0.02 && progress < 3.98 ? 1 : 0, transition: "opacity .2s" }}>
            {STEPS.map((s, i) => <a key={s.id} href={`#${s.id}`} aria-current={i === step ? "step" : undefined}>{s.name}</a>)}
          </nav>
          <div className="story-stage"><canvas ref={stage} aria-hidden /></div>
          <div className="story-steps">
            {STEPS.map((s, i) => (
              <div key={s.id} id={s.id} className="story-step" style={{ justifyContent: "flex-end" }}>
                <article className="story-card stack" style={{ gap: 8 }}>
                  <span className="meta">{i + 1} of 4 · {s.name}</span>
                  <h2 style={{ margin: 0 }}>{s.title}</h2>
                  <p className="muted" style={{ margin: 0 }}>{s.body}</p>
                  <ul className="meta" style={{ margin: 0 }}>{s.facts.map((f) => <li key={f}>{f}</li>)}</ul>
                  {i === 3 && <div className="row"><Link className="btn primary" href="/vision?demo=1">Open this in the workspace</Link><Link className="btn" href="/start">Guided steps</Link></div>}
                </article>
              </div>
            ))}
            <div style={{ height: "10vh" }} />
          </div>
        </section>
      )}
      {!reduced && <Cta />}
      <footer className="meta" style={{ textAlign: "center", padding: "24px 16px 40px" }}>
        Basemap: Natural Earth (public domain). Harbor County, its agencies and publishers are fictional. Nexavryn does not identify or track private people.
      </footer>
    </div>
  );
}

function Cta() {
  return (
    <section className="card stack" style={{ maxWidth: 720, margin: "24px auto", textAlign: "center", alignItems: "center" }}>
      <h2 style={{ margin: 0 }}>Try it on the training scenario</h2>
      <p className="muted" style={{ margin: 0 }}>Everything above runs in the workspace with the same fictional records. Public research mode connects to real public sources after you approve each one.</p>
      <div className="row"><Link className="btn primary lg" href="/terminal">Launch workspace</Link><Link className="btn lg" href="/start">Getting started</Link></div>
    </section>
  );
}
