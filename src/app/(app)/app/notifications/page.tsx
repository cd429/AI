import type { Metadata } from "next";
import Link from "next/link";
import { Bell } from "lucide-react";
import { requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { PageHeader } from "@/components/app/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { relativeTime } from "@/lib/utils";
import { markAllNotificationsReadAction } from "../shell-actions";
import { markNotificationReadAction } from "../workspace-actions";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const ctx = await requireOrg();
  const rows = await withUser(ctx.user.id, async (tx) =>
    (await tx.query("select id, kind, title, body, link, read_at, created_at from notifications where user_id = $1 and organization_id = $2 order by created_at desc limit 100", [ctx.user.id, ctx.org.id])).rows,
  );
  const unread = rows.filter((r) => !r.read_at).length;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Notifications"
        description="In-app alerts for imports, high-severity changes and new risks. Email delivery of alerts is planned."
        crumbs={[{ href: "/app", label: "Command Center" }, { label: "Notifications" }]}
        actions={unread > 0 ? <form action={markAllNotificationsReadAction}><Button size="sm" variant="secondary">Mark all read ({unread})</Button></form> : undefined}
      />
      {rows.length === 0 ? (
        <EmptyState icon={<Bell />} title="No notifications" description="You'll be notified here when a snapshot finishes analysing or a high-severity change is detected." />
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {rows.map((n) => (
              <li key={n.id} className={`flex items-start gap-3 px-4 py-3 ${n.read_at ? "" : "bg-accent-soft/40"}`}>
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-accent"}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{n.link ? <Link href={n.link} className="hover:text-accent">{n.title}</Link> : n.title}</div>
                  {n.body && <p className="mt-0.5 text-sm text-fg-2">{n.body}</p>}
                  <div className="mt-1 text-xs text-fg-3">{relativeTime(n.created_at)}{!n.read_at && <span className="sr-only"> · unread</span>}</div>
                </div>
                {!n.read_at && <form action={markNotificationReadAction.bind(null, n.id)}><Button size="sm" variant="ghost">Mark read</Button></form>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
