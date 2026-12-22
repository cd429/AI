"use client";
import Link from "next/link";
import { PurposeChip } from "./PurposeChip";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell, BookOpen, MessagesSquare, TableProperties, Network, SquareTerminal, Compass, Database, FileText, GitBranch, Globe2, HelpCircle, LogOut, Map as MapIcon, Search, Settings, ShieldCheck, Sparkles, Clock3, Wrench,
} from "lucide-react";
import { useApp } from "./AppContext";
import { Logo } from "./Logo";
import { api } from "./api";

const NAV = [
  { href: "/terminal", label: "Terminal", icon: SquareTerminal, key: "t" },
  { href: "/query", label: "Records", icon: TableProperties, key: "q" },
  { href: "/social", label: "Social", icon: MessagesSquare, key: "s" },
  { href: "/board", label: "Board", icon: Network, key: "b" },
  { href: "/vision", label: "Vision", icon: Sparkles, key: "v" },
  { href: "/reports", label: "Reports", icon: FileText, key: "r" },
  { href: "/dashboard", label: "Dashboard", icon: MapIcon, key: "m" },
];
const TOOLS = [
  { href: "/search", label: "Discover", icon: Search, key: "d" },
  { href: "/notebooks", label: "Notebooks", icon: BookOpen, key: "n" },
  { href: "/explore", label: "Explore", icon: Compass, key: "e" },
  { href: "/timeline", label: "Timeline", icon: Clock3, key: "l" },
  { href: "/graph", label: "Graph", icon: GitBranch, key: "g" },
  { href: "/alerts", label: "Alerts", icon: Bell, key: "a" },
];
const MISC = [
  { href: "/sources", label: "Data Sources", icon: Database, key: "o" },
  { href: "/governance", label: "Governance", icon: ShieldCheck, key: "y" },
  { href: "/settings", label: "Settings", icon: Settings, key: "," },
  { href: "/help", label: "Help", icon: HelpCircle, key: "h" },
  { href: "/start", label: "Getting started", icon: Globe2, key: "" },
];

function Clock({ tz }: { tz: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!now) return null;
  const local = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(now);
  const utc = now.toISOString().slice(11, 16) + " UTC";
  return (
    <span className="badge hide-md mono" title={`${utc} · display time zone ${tz}`} aria-label={`Local time ${local}. ${utc}`}>
      {local}
    </span>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { caps, setMode, toast } = useApp();
  const [palette, setPalette] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [toolsAnchor, setToolsAnchor] = useState<HTMLElement | null>(null);
  const [q, setQ] = useState("");
  const toolsBtn = useRef<HTMLButtonElement>(null);
  const gPressed = useRef<number>(0);

  const goSearch = useCallback(
    (text: string) => {
      if (!text.trim()) return;
      try {
        sessionStorage.setItem("meridian.pendingQuery", text.trim());
      } catch {}
      router.push("/search");
      window.dispatchEvent(new CustomEvent("meridian:query", { detail: text.trim() }));
    },
    [router],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        document.getElementById("global-search")?.focus();
        return;
      }
      if (e.key === "?") {
        router.push("/help");
        return;
      }
      if (e.key.toLowerCase() === "g") {
        if (Date.now() - gPressed.current < 900) return;
        gPressed.current = Date.now();
        return;
      }
      if (Date.now() - gPressed.current < 900) {
        const target = [...NAV, ...TOOLS, ...MISC].find((n) => n.key === e.key.toLowerCase());
        gPressed.current = 0;
        if (target) {
          e.preventDefault();
          router.push(target.href);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  const signOut = async () => {
    try {
      await api("/api/auth/logout", { body: {} });
    } catch {}
    location.href = new URL("/signin", location.origin).href;
  };

  const live = caps?.mode === "public-research";
  const collectionLabel = !caps ? "…" : caps.synthetic ? "Fixture data" : !caps.collection.enabled ? "Collection off" : caps.collection.paused ? "Collection paused" : "Collection on";
  return (
    <div className="app">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="topbar">
        <Link href="/" className="brand" aria-label="Nexavryn home">
          <Logo />
          <span className="brand-word hide-sm">NEXAVRYN</span>
        </Link>
        {caps?.trainingAvailable !== false && <label className="mode-chip">
          <span className="sr-only">Workspace mode</span>
          <select
            className="select"
            style={{ minHeight: 32, padding: "2px 8px", width: "auto", fontSize: 13 }}
            value={caps?.mode ?? "demo"}
            onChange={async (e) => {
              const m = e.target.value as "demo" | "public-research";
              try {
                await setMode(m);
              } catch (err) {
                toast((err as Error).message, "error");
                e.target.value = caps?.mode ?? "demo";
              }
            }}
          >
            <option value="demo">Training (fictional)</option>
            <option value="public-research">Public research</option>
          </select>
        </label>}
        <form
          className="global-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            goSearch(q);
          }}
        >
          <Search size={16} className="lead" aria-hidden />
          <label htmlFor="global-search" className="sr-only">Search or ask</label>
          <input id="global-search" className="input" placeholder={live ? "Search public sources or ask a question" : "Ask about the Harbor County scenario"} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
          <button type="button" className="kbd" onClick={() => setPalette(true)} aria-label="Ctrl K: open command palette" style={{ cursor: "pointer", minHeight: 24, minWidth: 44 }}>Ctrl K</button>
        </form>
        <div className="status-chips">
          {live && <PurposeChip />}
          {caps?.synthetic && <span className="badge training" title="Every record in this workspace is fictional.">Training • Fictional</span>}
          <Link href="/sources" className={`badge ${caps && !caps.synthetic && caps.sources.failing ? "warn" : ""}`} title={caps?.collection.reason} style={{ textDecoration: "none" }}>
            <span className="dot" aria-hidden />
            {collectionLabel}
          </Link>
          <Link href="/settings" className="badge hide-md" title={caps?.model.reason ?? caps?.model.label} style={{ textDecoration: "none" }}>
            {caps?.model.label ?? "…"}
          </Link>
          <Clock tz={caps?.displayTimezone ?? "America/New_York"} />
          <Link href="/alerts" className="btn ghost icon" aria-label="Alerts"><Bell size={18} /></Link>
          {caps?.authenticated && (
            <button className="btn ghost icon" onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut size={18} /></button>
          )}
        </div>
      </header>
      <nav className="rail" aria-label="Primary">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={path === n.href || path.startsWith(n.href + "/") ? "page" : undefined} aria-label={n.label}>
            <n.icon size={20} aria-hidden />
            <span className="tip" aria-hidden>{n.label}</span>
          </Link>
        ))}
        <button ref={toolsBtn} className="rail-extra" aria-haspopup="menu" aria-expanded={toolsOpen} aria-label="Tools" onClick={(e) => { setToolsAnchor(e.currentTarget); setToolsOpen((o) => !o); }}>
          <Wrench size={20} aria-hidden />
          <span className="tip" aria-hidden>Tools</span>
        </button>
        <div className="spacer" />
        <Link href="/sources" className="rail-extra" aria-current={path === "/sources" || path.startsWith("/sources/") ? "page" : undefined} aria-label="Data Sources">
          <Database size={20} aria-hidden />
          <span className="tip" aria-hidden>Data Sources</span>
        </Link>
        <Link href="/governance" className="rail-extra" aria-current={path === "/governance" ? "page" : undefined} aria-label="Governance">
          <ShieldCheck size={20} aria-hidden />
          <span className="tip" aria-hidden>Governance</span>
        </Link>
        <Link href="/settings" className="rail-extra" aria-current={path === "/settings" ? "page" : undefined} aria-label="Settings">
          <Settings size={20} aria-hidden />
          <span className="tip" aria-hidden>Settings</span>
        </Link>
        <Link href="/help" className="rail-extra" aria-current={path === "/help" ? "page" : undefined} aria-label="Help">
          <HelpCircle size={20} aria-hidden />
          <span className="tip" aria-hidden>Help</span>
        </Link>
      </nav>
      {toolsOpen && <ToolsMenu anchor={toolsAnchor} onClose={() => setToolsOpen(false)} />}
      <main id="main" className="main" tabIndex={-1}>
        {children}
      </main>
      {palette && <Palette onClose={() => setPalette(false)} onSearch={goSearch} />}
    </div>
  );
}

function ToolsMenu({ anchor, onClose }: { anchor: HTMLElement | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        anchor?.focus();
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const items = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && e.target !== anchor) onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [anchor, onClose]);
  const r = anchor?.getBoundingClientRect();
  const top = Math.min(r?.top ?? 100, window.innerHeight - 220);
  return (
    <div ref={ref} className="menu" role="menu" aria-label="Tools" style={{ left: (r?.right ?? 60) + 6, top }}>
      {TOOLS.map((t) => (
        <Link key={t.href} href={t.href} role="menuitem" onClick={onClose}>
          <t.icon size={16} aria-hidden /> {t.label} <span className="spacer" /> <span className="kbd">G {t.key.toUpperCase()}</span>
        </Link>
      ))}
    </div>
  );
}

function Palette({ onClose, onSearch }: { onClose: () => void; onSearch: (q: string) => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const prev = useRef<HTMLElement | null>(null);
  useEffect(() => {
    prev.current = document.activeElement as HTMLElement;
    return () => prev.current?.focus();
  }, []);
  const items = useMemo(() => {
    const all = [
      ...[...NAV, ...TOOLS, ...MISC].map((n) => ({ label: `Go to ${n.label}`, hint: n.key ? `G ${n.key.toUpperCase()}` : "", run: () => router.push(n.href) })),
      { label: "Open the Harbor County demo in Vision", hint: "", run: () => router.push("/vision?demo=1") },
      { label: "Create a report", hint: "", run: () => router.push("/reports?new=1") },
      { label: "New notebook", hint: "", run: () => router.push("/notebooks?new=1") },
    ];
    const f = q.trim().toLowerCase();
    const list = f ? all.filter((i) => i.label.toLowerCase().includes(f)) : all;
    return f ? [{ label: `Search for “${q.trim()}”`, hint: "Enter", run: () => onSearch(q) }, ...list] : list;
  }, [q, router, onSearch]);
  useEffect(() => setSel(0), [q]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Command palette"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, items.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
          if (e.key === "Enter") { e.preventDefault(); items[sel]?.run(); onClose(); }
          if (e.key === "Tab") e.preventDefault();
        }}>
        <div className="dialog-head">
          <Search size={16} aria-hidden />
          <input autoFocus className="input" style={{ border: 0, background: "transparent" }} placeholder="Type a command or search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Command" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={`pal-${sel}`} />
          <span className="kbd">Esc</span>
        </div>
        <ul className="palette-list" id="palette-list" role="listbox">
          {items.map((it, i) => (
            <li key={it.label} role="presentation">
              <button id={`pal-${i}`} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => { it.run(); onClose(); }} tabIndex={-1}>
                {it.label}
                <span className="spacer" />
                {it.hint && <span className="kbd">{it.hint}</span>}
              </button>
            </li>
          ))}
          {!items.length && <li className="empty">No matching command.</li>}
        </ul>
      </div>
    </div>
  );
}
