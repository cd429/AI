"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Boxes, Calculator, CreditCard, Home, Plus, Settings, ShieldAlert } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

export interface SidebarApp {
  id: string;
  name: string;
}

/** A short, plain-language navigation. Per-application pages live in the application's own tabs. */
export function Sidebar({ apps, isAdmin }: { apps: SidebarApp[]; isAdmin: boolean }) {
  const pathname = usePathname();
  const main = [
    { href: "/app", label: "Home", icon: Home, exact: true },
    { href: "/app/applications", label: "Applications", icon: Boxes, exact: true },
    { href: "/app/cost", label: "Cost planner", icon: Calculator },
    { href: "/app/activity", label: "Activity", icon: Activity },
  ];
  const bottom = [
    { href: "/app/settings", label: "Settings", icon: Settings },
    { href: "/app/billing", label: "Plan & billing", icon: CreditCard },
    ...(isAdmin ? [{ href: "/admin", label: "Founder console", icon: ShieldAlert }] : []),
  ];
  const active = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(href + "/"));
  const link = (item: { href: string; label: string; icon: typeof Home; exact?: boolean }) => (
    <Link
      key={item.href}
      href={item.href}
      aria-current={active(item.href, item.exact) ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg",
        active(item.href, item.exact) && "bg-accent-soft font-medium text-accent hover:bg-accent-soft hover:text-accent",
      )}
    >
      <item.icon className="size-4 shrink-0" aria-hidden />
      {item.label}
    </Link>
  );

  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border bg-bg-2 md:flex" aria-label="Primary">
      <Link href="/app" className="flex h-16 items-center gap-2.5 px-5" aria-label="NEXAVRYN home">
        <LogoMark className="size-7 shrink-0" />
        <span className="text-[13px] font-semibold tracking-[0.16em]">NEXAVRYN</span>
      </Link>
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pb-4">
        {main.map(link)}
        <div className="mt-6 flex items-center justify-between px-3 pb-1">
          <span className="text-xs font-medium text-fg-3">Your applications</span>
          <Link href="/app/applications/new" className="rounded p-0.5 text-fg-3 hover:bg-surface-2 hover:text-fg" aria-label="New application" title="New application"><Plus className="size-3.5" /></Link>
        </div>
        {apps.length === 0 ? (
          <Link href="/app/applications/new" className="px-3 py-1.5 text-sm text-accent hover:underline">Add your first app</Link>
        ) : (
          apps.slice(0, 8).map((a) => {
            const on = pathname.startsWith(`/app/applications/${a.id}`);
            return (
              <Link key={a.id} href={`/app/applications/${a.id}`} aria-current={on ? "page" : undefined} className={cn("flex items-center gap-3 truncate rounded-lg px-3 py-1.5 text-sm text-fg-2 hover:bg-surface-2 hover:text-fg", on && "bg-surface-2 font-medium text-fg")}>
                <span className={cn("size-1.5 shrink-0 rounded-full", on ? "bg-accent" : "bg-border-strong")} aria-hidden />
                <span className="truncate">{a.name}</span>
              </Link>
            );
          })
        )}
        {apps.length > 8 && <Link href="/app/applications" className="px-3 py-1 text-xs text-fg-3 hover:text-fg">View all {apps.length}</Link>}
        <div className="mt-auto flex flex-col gap-1 border-t border-border pt-3">{bottom.map(link)}</div>
      </nav>
    </aside>
  );
}
