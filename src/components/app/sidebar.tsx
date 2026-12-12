"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity, AppWindow, Bell, Boxes, ChevronsLeft, ChevronsRight, CreditCard, FileCode2, GitCompareArrows,
  LayoutDashboard, Layers, LifeBuoy, Network, ScrollText, Settings, ShieldAlert, Users, Calculator, Sparkles,
} from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

export interface SidebarApp {
  id: string;
  name: string;
}

type Item = { href: string; label: string; icon: typeof Activity; requiresApp?: boolean; exact?: boolean };

export function Sidebar({ apps, canSeeAudit, isAdmin }: { apps: SidebarApp[]; canSeeAudit: boolean; isAdmin: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [lastApp, setLastApp] = useState<string | null>(null);

  const match = pathname.match(/^\/app\/applications\/([0-9a-f-]{36})/);
  const currentApp = match?.[1] ?? (lastApp && apps.some((a) => a.id === lastApp) ? lastApp : apps[0]?.id ?? null);

  useEffect(() => {
    setCollapsed(localStorage.getItem("nx-sidebar") === "collapsed");
    setLastApp(localStorage.getItem("nx-last-app"));
  }, []);
  useEffect(() => {
    if (match?.[1]) localStorage.setItem("nx-last-app", match[1]);
  }, [match]);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem("nx-sidebar", next ? "collapsed" : "open");
  };

  const appHref = (suffix: string) => (currentApp ? `/app/applications/${currentApp}${suffix}` : "/app/applications");
  const groups: { title: string; items: Item[] }[] = [
    {
      title: "Command Center",
      items: [
        { href: "/app", label: "Overview", icon: LayoutDashboard, exact: true },
        { href: "/app/applications", label: "Application Portfolio", icon: Boxes, exact: true },
        { href: "/app/activity", label: "Activity Feed", icon: Activity },
        { href: "/app/notifications", label: "Notifications", icon: Bell },
      ],
    },
    {
      title: "Software Intelligence",
      items: [
        { href: appHref("/blueprint"), label: "Application Blueprint", icon: Layers, requiresApp: true },
        { href: appHref("/architecture"), label: "Architecture Map", icon: Network, requiresApp: true },
        { href: appHref("/blueprint#stack"), label: "Technology Stack", icon: FileCode2, requiresApp: true },
      ],
    },
    {
      title: "Operations",
      items: [
        { href: appHref("/changes"), label: "Change Intelligence", icon: GitCompareArrows, requiresApp: true },
        { href: appHref("/risks"), label: "Risk Register", icon: ShieldAlert, requiresApp: true },
        { href: "/app/cost", label: "Cost Intelligence", icon: Calculator },
      ],
    },
    {
      title: "Continuity",
      items: [
        { href: appHref("/continuity#context"), label: "AI Context", icon: Sparkles, requiresApp: true },
        { href: appHref("/continuity#recovery"), label: "Recovery Center", icon: LifeBuoy, requiresApp: true },
      ],
    },
    {
      title: "Administration",
      items: [
        { href: "/app/settings#team", label: "Team", icon: Users },
        { href: "/app/settings", label: "Organization Settings", icon: Settings, exact: true },
        { href: "/app/billing", label: "Billing", icon: CreditCard },
        ...(canSeeAudit ? [{ href: "/app/activity?view=audit", label: "Audit Logs", icon: ScrollText }] : []),
      ],
    },
  ];

  const isActive = (item: Item) => {
    const base = item.href.split("#")[0].split("?")[0];
    if (item.exact) return pathname === base;
    return pathname === base || pathname.startsWith(base + "/");
  };

  return (
    <aside className={cn("sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-bg-2 transition-[width] duration-200 md:flex", collapsed ? "w-14" : "w-60")} aria-label="Primary">
      <div className="flex h-14 items-center gap-2 border-b border-border px-3">
        <Link href="/app" className="flex items-center gap-2" aria-label="NEXAVRYN overview">
          <LogoMark className="size-7 shrink-0" />
          {!collapsed && <span className="text-[13px] font-semibold tracking-[0.18em]">NEXAVRYN</span>}
        </Link>
      </div>
      {!collapsed && (
        <div className="border-b border-border p-3">
          <label htmlFor="app-select" className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-fg-3">Application</label>
          {apps.length ? (
            <select
              id="app-select"
              value={currentApp ?? ""}
              onChange={(e) => router.push(`/app/applications/${e.target.value}`)}
              className="h-8 w-full rounded-md border border-border bg-surface px-2 text-xs text-fg"
            >
              {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          ) : (
            <Link href="/app/applications/new" className="flex h-8 items-center gap-1.5 rounded-md border border-dashed border-border px-2 text-xs text-fg-2 hover:text-fg"><AppWindow className="size-3.5" />Create your first application</Link>
          )}
        </div>
      )}
      <nav className="flex-1 overflow-y-auto px-2 py-3">
        {groups.map((g) => (
          <div key={g.title} className="mb-4">
            {!collapsed && <div className="mb-1 px-2 text-[10px] font-medium uppercase tracking-wider text-fg-3">{g.title}</div>}
            <ul className="space-y-0.5">
              {g.items.map((item) => {
                const disabled = item.requiresApp && !currentApp;
                const active = isActive(item);
                return (
                  <li key={item.label}>
                    <Link
                      href={disabled ? "/app/applications/new" : item.href}
                      aria-current={active ? "page" : undefined}
                      title={collapsed ? item.label : disabled ? "Create an application first" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] text-fg-2 hover:bg-surface hover:text-fg",
                        active && "bg-surface text-fg shadow-[inset_2px_0_0_var(--accent)]",
                        disabled && "opacity-60",
                      )}
                    >
                      <item.icon className="size-4 shrink-0" aria-hidden />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {isAdmin && (
          <Link href="/admin" className="mx-0 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] text-warning hover:bg-surface">
            <ShieldAlert className="size-4" />{!collapsed && "Founder console"}
          </Link>
        )}
      </nav>
      <button onClick={toggle} className="flex h-10 items-center justify-center gap-2 border-t border-border text-xs text-fg-3 hover:text-fg" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
        {collapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" />Collapse</>}
      </button>
    </aside>
  );
}
