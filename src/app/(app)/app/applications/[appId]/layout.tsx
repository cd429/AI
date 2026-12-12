import { notFound } from "next/navigation";
import { requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { getApplication } from "@/lib/data/apps";
import { AppTabs } from "@/components/app/app-tabs";
import { AppIcon } from "@/components/app/app-icon";
import { Badge } from "@/components/ui/badge";

export default async function ApplicationLayout({ children, params }: LayoutProps<"/app/applications/[appId]">) {
  const { appId } = await params;
  const ctx = await requireOrg();
  const app = await withUser(ctx.user.id, (tx) => getApplication(tx, ctx.org.id, appId));
  if (!app) notFound();
  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-4 flex items-center gap-3">
        <AppIcon icon={app.icon} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold">{app.name}</span>
            {app.is_demo && <Badge tone="warning">Synthetic demo data</Badge>}
            {app.status === "archived" && <Badge>Archived</Badge>}
            <Badge tone="outline">{app.environment}</Badge>
          </div>
          {app.production_url && <a href={app.production_url} className="font-mono text-xs text-fg-3 hover:text-fg" rel="noopener noreferrer nofollow" target="_blank">{app.production_url}</a>}
        </div>
      </div>
      <AppTabs appId={app.id} />
      <div className="pt-6">{children}</div>
    </div>
  );
}
