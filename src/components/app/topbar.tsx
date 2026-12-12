import Link from "next/link";
import { Bell, ChevronDown, LogOut, Menu, Settings } from "lucide-react";
import { logoutAction } from "@/app/(auth)/actions";
import { switchOrgAction } from "@/app/(app)/app/shell-actions";
import { CommandTrigger } from "./command-palette";
import { ThemeToggle } from "./theme-toggle";

export function Topbar({
  orgs,
  currentOrgId,
  email,
  displayName,
  unread,
  mobileLinks,
}: {
  orgs: { id: string; name: string; role: string }[];
  currentOrgId: string;
  email: string;
  displayName: string | null;
  unread: number;
  mobileLinks: { href: string; label: string }[];
}) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-bg/85 px-4 backdrop-blur md:px-8">
      <details className="relative md:hidden">
        <summary className="flex size-9 cursor-pointer list-none items-center justify-center rounded-lg border border-border [&::-webkit-details-marker]:hidden" aria-label="Open navigation"><Menu className="size-4" /></summary>
        <nav className="absolute left-0 top-10 z-40 w-60 rounded-md border border-border bg-surface p-1.5 shadow-xl">
          {mobileLinks.map((l) => <Link key={l.href + l.label} href={l.href} className="block rounded px-2 py-1.5 text-sm text-fg-2 hover:bg-surface-2 hover:text-fg">{l.label}</Link>)}
        </nav>
      </details>

      {orgs.length > 1 && (
        <form action={switchOrgAction} className="flex items-center gap-1.5">
          <label htmlFor="org-switch" className="sr-only">Organization</label>
          <select id="org-switch" name="orgId" defaultValue={currentOrgId} className="h-9 max-w-[11rem] truncate rounded-lg border border-border bg-surface px-2 text-sm text-fg">
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <button className="h-9 rounded-lg border border-border px-2.5 text-sm text-fg-2 hover:text-fg">Switch</button>
        </form>
      )}

      <div className="flex flex-1"><CommandTrigger /></div>

      <Link href="/app/notifications" className="relative flex size-9 items-center justify-center rounded-lg text-fg-2 hover:bg-surface-2 hover:text-fg" aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}>
        <Bell className="size-4" />
        {unread > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-accent px-1 text-center font-mono text-[10px] leading-4 text-accent-fg">{unread > 99 ? "99+" : unread}</span>}
      </Link>
      <details className="relative">
        <summary className="flex h-9 cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-sm text-fg-2 hover:bg-surface-2 hover:text-fg [&::-webkit-details-marker]:hidden" aria-label="Account menu">
          <span className="flex size-7 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent" aria-hidden>{(displayName ?? email).slice(0, 1).toUpperCase()}</span><span className="hidden max-w-[8rem] truncate sm:inline">{displayName ?? email}</span><ChevronDown className="size-3" />
        </summary>
        <div className="absolute right-0 top-11 z-40 w-60 rounded-lg border border-border bg-surface p-1.5 shadow-xl">
          <div className="truncate px-2 py-1.5 text-xs text-fg-3">{email}</div>
          <div className="flex items-center justify-between px-2 py-1.5 text-sm text-fg-2">Theme<ThemeToggle /></div>
          <Link href="/app/settings#account" className="flex items-center gap-2 rounded px-2 py-1.5 text-sm text-fg-2 hover:bg-surface-2 hover:text-fg"><Settings className="size-3.5" />Account settings</Link>
          <form action={logoutAction}>
            <button className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-fg-2 hover:bg-surface-2 hover:text-fg"><LogOut className="size-3.5" />Sign out</button>
          </form>
        </div>
      </details>
    </header>
  );
}
