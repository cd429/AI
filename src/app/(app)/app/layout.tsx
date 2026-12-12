import { env } from "@/lib/env";
import { requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { Sidebar } from "@/components/app/sidebar";
import { Topbar } from "@/components/app/topbar";
import { CommandPalette, type Command } from "@/components/app/command-palette";
import { ToastProvider } from "@/components/app/toast";
import { VerifyBanner } from "./verify-banner";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const ctx = await requireOrg();
  const { apps, unread } = await withUser(ctx.user.id, async (tx) => {
    const a = await tx.query("select id, name from applications where organization_id = $1 and status = 'active' order by name", [ctx.org.id]);
    const n = await tx.query("select count(*)::int as n from notifications where user_id = $1 and read_at is null", [ctx.user.id]);
    return { apps: a.rows as { id: string; name: string }[], unread: n.rows[0].n as number };
  });

  const pages: Command[] = [
    { id: "overview", label: "Overview", group: "Command Center", href: "/app" },
    { id: "portfolio", label: "Application Portfolio", group: "Command Center", href: "/app/applications" },
    { id: "new-app", label: "Create application", group: "Actions", href: "/app/applications/new", keywords: "add new" },
    { id: "activity", label: "Activity Feed", group: "Command Center", href: "/app/activity" },
    { id: "notifications", label: "Notifications", group: "Command Center", href: "/app/notifications" },
    { id: "cost", label: "Cost Intelligence — simulator", group: "Operations", href: "/app/cost", keywords: "pricing margin" },
    { id: "settings", label: "Organization settings", group: "Administration", href: "/app/settings" },
    { id: "team", label: "Team", group: "Administration", href: "/app/settings#team", keywords: "members invite" },
    { id: "billing", label: "Billing", group: "Administration", href: "/app/billing", keywords: "plan subscription" },
    { id: "demo", label: "Public live demo (SHIFTZULU)", group: "Help", href: "/demo" },
    { id: "docs", label: "Documentation", group: "Help", href: "/docs" },
  ];
  const appCommands: Command[] = apps.flatMap((a) => [
    { id: `${a.id}-o`, label: a.name, group: "Application", href: `/app/applications/${a.id}` },
    { id: `${a.id}-b`, label: `${a.name} — Blueprint`, group: "Application", href: `/app/applications/${a.id}/blueprint` },
    { id: `${a.id}-a`, label: `${a.name} — Architecture map`, group: "Application", href: `/app/applications/${a.id}/architecture` },
    { id: `${a.id}-c`, label: `${a.name} — Changes`, group: "Application", href: `/app/applications/${a.id}/changes` },
    { id: `${a.id}-r`, label: `${a.name} — Risks`, group: "Application", href: `/app/applications/${a.id}/risks` },
    { id: `${a.id}-x`, label: `${a.name} — Context & recovery`, group: "Application", href: `/app/applications/${a.id}/continuity` },
  ]);

  return (
    <ToastProvider>
      <div className="flex min-h-screen">
        <Sidebar apps={apps} isAdmin={ctx.user.isPlatformAdmin} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar
            orgs={ctx.memberships}
            currentOrgId={ctx.org.id}
            email={ctx.user.email}
            displayName={ctx.user.displayName}
            unread={unread}
            mobileLinks={[
              { href: "/app", label: "Home" }, { href: "/app/applications", label: "Applications" }, { href: "/app/cost", label: "Cost planner" },
              { href: "/app/activity", label: "Activity" }, { href: "/app/settings", label: "Settings" }, { href: "/app/billing", label: "Plan & billing" },
            ]}
          />
          {!ctx.user.emailVerified && <VerifyBanner required={env.requireEmailVerification} />}
          <main id="main" className="flex-1 px-4 py-8 md:px-10">{children}</main>
        </div>
      </div>
      <CommandPalette commands={[...pages, ...appCommands]} />
    </ToastProvider>
  );
}
