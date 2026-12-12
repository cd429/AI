"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function AppTabs({ appId }: { appId: string }) {
  const pathname = usePathname();
  const base = `/app/applications/${appId}`;
  const tabs = [
    { href: base, label: "Overview" },
    { href: `${base}/blueprint`, label: "Blueprint" },
    { href: `${base}/architecture`, label: "Architecture" },
    { href: `${base}/changes`, label: "Changes" },
    { href: `${base}/risks`, label: "Risks" },
    { href: `${base}/continuity`, label: "Context & Recovery" },
    { href: `${base}/settings`, label: "Settings" },
  ];
  return (
    <nav aria-label="Application sections" className="-mx-1 flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((t) => {
        const active = t.href === base ? pathname === base : pathname.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined} className={cn("whitespace-nowrap border-b-2 border-transparent px-3 pb-3 pt-1 text-sm text-fg-3 hover:text-fg", active && "border-accent font-medium text-fg")}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
