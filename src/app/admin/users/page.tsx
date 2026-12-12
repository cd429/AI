import type { Metadata } from "next";
import { withSystem } from "@/lib/db";
import { requirePlatformAdmin } from "@/lib/authz";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, Td, Th } from "@/components/ui/table";
import { formatDate, relativeTime } from "@/lib/utils";
import { suspendUserAction, unsuspendUserAction } from "../actions";

export const metadata: Metadata = { title: "Users" };

export default async function AdminUsers({ searchParams }: PageProps<"/admin/users">) {
  const admin = await requirePlatformAdmin();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const users = await withSystem(async (tx) => (await tx.query(
    `select u.id, u.email, u.display_name, u.email_verified_at, u.is_platform_admin, u.suspended_at, u.suspended_reason, u.created_at,
            (select max(last_seen_at) from sessions s where s.user_id = u.id) as last_seen,
            (select count(*)::int from organization_members m where m.user_id = u.id) as orgs
       from users u where ($1 = '' or u.email ilike '%' || $1 || '%' or u.display_name ilike '%' || $1 || '%')
      order by u.created_at desc limit 100`,
    [q],
  )).rows);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-xl font-semibold">Users</h1><p className="text-sm text-fg-2">Suspending a user signs them out everywhere and blocks sign-in. Every action is audited.</p></div>
        <form className="flex gap-2"><Input name="q" defaultValue={q} placeholder="Search email or name" aria-label="Search users" className="w-64" /><Button variant="secondary">Search</Button></form>
      </div>
      <Card className="overflow-x-auto">
        <Table>
          <thead><tr><Th>User</Th><Th>Status</Th><Th>Orgs</Th><Th>Joined</Th><Th>Last seen</Th><Th className="text-right">Action</Th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <Td><div className="font-medium">{u.display_name ?? "—"}</div><div className="text-xs text-fg-3">{u.email}</div></Td>
                <Td className="space-x-1">
                  {u.is_platform_admin && <Badge tone="warning">admin</Badge>}
                  {u.suspended_at ? <Badge tone="critical" title={u.suspended_reason ?? ""}>suspended</Badge> : <Badge tone="success">active</Badge>}
                  {!u.email_verified_at && <Badge>unverified</Badge>}
                </Td>
                <Td>{u.orgs}</Td>
                <Td className="text-xs text-fg-3">{formatDate(u.created_at)}</Td>
                <Td className="text-xs text-fg-3">{u.last_seen ? relativeTime(u.last_seen) : "—"}</Td>
                <Td className="text-right">
                  {u.id === admin.id || u.is_platform_admin ? null : u.suspended_at ? (
                    <form action={unsuspendUserAction.bind(null, u.id)}><Button size="sm" variant="secondary">Unsuspend</Button></form>
                  ) : (
                    <form action={suspendUserAction.bind(null, u.id)} className="flex justify-end gap-1"><Input name="reason" placeholder="Reason (required)" required minLength={3} className="h-8 w-44" aria-label="Suspension reason" /><Button size="sm" variant="danger">Suspend</Button></form>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
