import type { Metadata } from "next";
import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/authz";
import { Logo } from "@/components/brand/logo";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: { default: "Founder console", template: "%s · Founder console" }, robots: { index: false } };

const NAV = [
  ["/admin", "Overview"], ["/admin/users", "Users"], ["/admin/flags", "Feature flags"], ["/admin/plans", "Plans"],
  ["/admin/jobs", "Failed jobs"], ["/admin/support", "Support"], ["/admin/audit", "Audit"],
] as const;

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const admin = await requirePlatformAdmin();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-border bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-3">
          <Link href="/admin" className="flex items-center gap-2"><Logo /><Badge tone="warning">Founder console</Badge></Link>
          <nav aria-label="Admin" className="flex flex-wrap gap-1 text-sm">
            {NAV.map(([href, label]) => <Link key={href} href={href} className="rounded-md px-2.5 py-1 text-fg-2 hover:bg-surface hover:text-fg">{label}</Link>)}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-xs text-fg-3"><span>{admin.email}</span><Link href="/app" className="text-accent hover:underline">Back to app</Link></div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
