import type { Metadata } from "next";
import Link from "next/link";
import { Archive, Boxes, PlayCircle, Plus } from "lucide-react";
import { requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { listApplications } from "@/lib/data/apps";
import { PageHeader } from "@/components/app/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty";
import { buttonVariants } from "@/components/ui/button";
import { AppIcon } from "@/components/app/app-icon";
import { relativeTime } from "@/lib/utils";
import { loadDemoAction } from "./actions";

export const metadata: Metadata = { title: "Application Portfolio" };

export default async function PortfolioPage({ searchParams }: PageProps<"/app/applications">) {
  const ctx = await requireOrg();
  const sp = await searchParams;
  const showArchived = sp.archived === "1";
  const apps = await withUser(ctx.user.id, (tx) => listApplications(tx, ctx.org.id, { includeArchived: showArchived }));
  const visible = showArchived ? apps.filter((a) => a.status === "archived") : apps;
  const nonDemo = apps.filter((a) => !a.is_demo && a.status === "active").length;

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Application Portfolio"
        description={`${nonDemo} of ${ctx.plan.limits.applications} application${ctx.plan.limits.applications === 1 ? "" : "s"} used on the ${ctx.plan.name} plan. Demo applications do not count.`}
        crumbs={[{ href: "/app", label: "Command Center" }, { label: "Portfolio" }]}
        actions={
          <>
            <Link href={showArchived ? "/app/applications" : "/app/applications?archived=1"} className={buttonVariants({ variant: "ghost", size: "sm" })}><Archive />{showArchived ? "Show active" : "Show archived"}</Link>
            {!apps.some((a) => a.is_demo && a.status === "active") && (
              <form action={loadDemoAction}><button className={buttonVariants({ variant: "secondary", size: "sm" })}><PlayCircle />Load SHIFTZULU demo</button></form>
            )}
            <Link href="/app/applications/new" className={buttonVariants({ size: "sm" })}><Plus />New application</Link>
          </>
        }
      />
      {visible.length === 0 ? (
        <EmptyState icon={<Boxes />} title={showArchived ? "No archived applications" : "No applications yet"} description={showArchived ? undefined : "Create one and upload a repository ZIP to generate its blueprint."} action={showArchived ? undefined : <Link href="/app/applications/new" className={buttonVariants()}><Plus />Create application</Link>} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((a) => {
            const techs = (a.technologies ?? []).filter((t) => ["framework", "database", "payments", "auth", "hosting", "ai_provider", "email"].includes(t.category)).slice(0, 6);
            return (
              <Link key={a.id} href={`/app/applications/${a.id}`} className="group">
                <Card className="h-full p-4 transition-colors group-hover:border-border-strong">
                  <div className="flex items-start gap-3">
                    <AppIcon icon={a.icon} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h2 className="truncate font-medium">{a.name}</h2>
                        {a.is_demo && <Badge tone="warning">Synthetic demo</Badge>}
                        {a.status === "archived" && <Badge>Archived</Badge>}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-fg-2">{a.description || "No description."}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1">
                    {techs.length ? techs.map((t) => <Badge key={t.key} tone="outline">{t.name}</Badge>) : <span className="text-xs text-fg-3">Not analysed yet</span>}
                  </div>
                  <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-3 text-xs">
                    <div><dt className="text-fg-3">Last scan</dt><dd className="mt-0.5 text-fg">{relativeTime(a.last_scan_at)}</dd></div>
                    <div><dt className="text-fg-3">Open risks</dt><dd className={`mt-0.5 font-mono ${a.open_risks ? "text-warning" : "text-fg"}`}>{a.open_risks}</dd></div>
                    <div><dt className="text-fg-3">Unreviewed</dt><dd className={`mt-0.5 font-mono ${a.unreviewed_changes ? "text-accent" : "text-fg"}`}>{a.unreviewed_changes}</dd></div>
                  </dl>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
