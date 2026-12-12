import type { Metadata } from "next";
import { can, requireOrg } from "@/lib/authz";
import { withSystem, withUser } from "@/lib/db";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Table, Td, Th } from "@/components/ui/table";
import { SubmitButton } from "@/components/app/form-bits";
import { ActionForm } from "@/components/app/action-form";
import { ConfirmSubmit } from "@/components/app/confirm-button";
import { formatDate, relativeTime } from "@/lib/utils";
import {
  changePasswordAction, changeRoleAction, createOrgAction, deleteAccountAction, inviteMemberAction, removeMemberAction,
  revokeInvitationAction, revokeSessionAction, signOutOthersAction, updateOrgAction, updateProfileAction,
} from "../workspace-actions";

export const metadata: Metadata = { title: "Settings" };

const ROLE_HELP: Record<string, string> = {
  owner: "Everything, including billing and deleting the organization",
  admin: "Manage members, applications and settings",
  developer: "Create applications, import snapshots, edit ownership",
  analyst: "Review changes and risks, export packages",
  viewer: "Read-only access and exports",
};

export default async function SettingsPage() {
  const ctx = await requireOrg();
  const canManage = can(ctx.role, "members.manage");
  const { members, invitations } = await withUser(ctx.user.id, async (tx) => {
    const m = await tx.query("select user_id, role, created_at from organization_members where organization_id = $1 order by created_at", [ctx.org.id]);
    const inv = canManage
      ? (await tx.query("select id, email, role, expires_at, created_at from organization_invitations where organization_id = $1 and accepted_at is null and revoked_at is null and expires_at > now() order by created_at desc", [ctx.org.id])).rows
      : [];
    return { members: m.rows, invitations: inv };
  });
  // Users are a system table: resolve names/emails only for confirmed members of this org.
  const { people, sessions } = await withSystem(async (tx) => {
    const p = await tx.query("select id, email, display_name from users where id = any($1::uuid[])", [members.map((m) => m.user_id)]);
    const s = await tx.query("select id, created_at, last_seen_at, ip, user_agent from sessions where user_id = $1 and expires_at > now() order by last_seen_at desc", [ctx.user.id]);
    return { people: new Map(p.rows.map((r) => [r.id, r])), sessions: s.rows };
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader title="Settings" description="Organization, team and account" crumbs={[{ href: "/app", label: "Command Center" }, { label: "Settings" }]} />

      <Card id="organization" className="scroll-mt-20">
        <CardHeader title="Organization" description={ctx.org.isPersonal ? "This is your personal workspace. Create a team organization to collaborate." : "Shared workspace for your team"} action={<Badge tone="outline">{ctx.plan.name} plan</Badge>} />
        <CardBody className="grid gap-6 md:grid-cols-2">
          <ActionForm action={updateOrgAction} className="space-y-3">
            <Field label="Organization name" htmlFor="org-name"><Input id="org-name" name="name" defaultValue={ctx.org.name} maxLength={120} required disabled={!can(ctx.role, "org.manage")} /></Field>
            <SubmitButton size="sm" disabled={!can(ctx.role, "org.manage")}>Save</SubmitButton>
          </ActionForm>
          <ActionForm action={createOrgAction} className="space-y-3">
            <Field label="Create a team organization" htmlFor="new-org" hint="You become its owner. Each organization has its own plan and applications."><Input id="new-org" name="name" placeholder="Acme Inc." maxLength={120} required /></Field>
            <SubmitButton size="sm" variant="secondary">Create organization</SubmitButton>
          </ActionForm>
        </CardBody>
      </Card>

      <Card id="team" className="scroll-mt-20">
        <CardHeader title="Team" description={`${members.length} of ${ctx.plan.limits.members} member${ctx.plan.limits.members === 1 ? "" : "s"} on the ${ctx.plan.name} plan`} />
        <div className="overflow-x-auto">
          <Table>
            <thead><tr><Th>Member</Th><Th>Role</Th><Th>Joined</Th><Th className="text-right">Actions</Th></tr></thead>
            <tbody>
              {members.map((m) => {
                const u = people.get(m.user_id);
                const self = m.user_id === ctx.user.id;
                return (
                  <tr key={m.user_id}>
                    <Td><div className="font-medium">{u?.display_name ?? "—"}{self && <span className="ml-1 text-xs text-fg-3">(you)</span>}</div><div className="text-xs text-fg-3">{u?.email}</div></Td>
                    <Td>
                      {canManage && !self && m.role !== "owner" ? (
                        <form action={changeRoleAction.bind(null, m.user_id)} className="flex items-center gap-1">
                          <Select name="role" defaultValue={m.role} aria-label="Role" className="h-8 w-32">{["admin", "developer", "analyst", "viewer"].map((r) => <option key={r}>{r}</option>)}</Select>
                          <Button size="sm" variant="ghost">Update</Button>
                        </form>
                      ) : <span title={ROLE_HELP[m.role]}><Badge tone={m.role === "owner" ? "accent" : "neutral"}>{m.role}</Badge></span>}
                    </Td>
                    <Td className="text-xs text-fg-3">{formatDate(m.created_at)}</Td>
                    <Td className="text-right">
                      {(self ? !ctx.org.isPersonal : canManage && m.role !== "owner") && (
                        <form className="inline">
                          <ConfirmSubmit size="sm" variant="ghost" title={self ? "Leave organization?" : "Remove member?"} description={self ? "You will lose access to this organization's applications." : `${u?.email ?? "This member"} will lose access immediately.`} confirmLabel={self ? "Leave" : "Remove"} formAction={removeMemberAction.bind(null, m.user_id)}>{self ? "Leave" : "Remove"}</ConfirmSubmit>
                        </form>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </div>
        {canManage && !ctx.org.isPersonal && (
          <CardBody className="space-y-4 border-t border-border">
            <ActionForm action={inviteMemberAction} className="grid items-end gap-3 md:grid-cols-[1fr_160px_auto]" resetOnOk>
              <Field label="Invite by email" htmlFor="inv-email"><Input id="inv-email" type="email" name="email" placeholder="teammate@company.com" required /></Field>
              <Field label="Role" htmlFor="inv-role"><Select id="inv-role" name="role" defaultValue="developer">{["admin", "developer", "analyst", "viewer"].map((r) => <option key={r}>{r}</option>)}</Select></Field>
              <SubmitButton>Send invitation</SubmitButton>
            </ActionForm>
            {invitations.length > 0 && (
              <div>
                <h3 className="mb-2 text-xs font-medium text-fg-2">Pending invitations</h3>
                <ul className="divide-y divide-border rounded-md border border-border">
                  {invitations.map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span>{i.email} <Badge className="ml-1">{i.role}</Badge></span>
                      <span className="flex items-center gap-2 text-xs text-fg-3">expires {formatDate(i.expires_at)}
                        <form action={revokeInvitationAction.bind(null, i.id)}><Button size="sm" variant="ghost">Revoke</Button></form>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardBody>
        )}
        <CardBody className="border-t border-border">
          <dl className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-5">
            {Object.entries(ROLE_HELP).map(([r, h]) => <div key={r}><dt className="font-medium text-fg">{r}</dt><dd className="text-fg-3">{h}</dd></div>)}
          </dl>
        </CardBody>
      </Card>

      <Card id="account" className="scroll-mt-20">
        <CardHeader title="Account" description={ctx.user.email} action={ctx.user.emailVerified ? <Badge tone="success">Email verified</Badge> : <Badge tone="warning">Email not verified</Badge>} />
        <CardBody className="grid gap-6 md:grid-cols-2">
          <ActionForm action={updateProfileAction} className="space-y-3">
            <Field label="Display name" htmlFor="display-name"><Input id="display-name" name="displayName" defaultValue={ctx.user.displayName ?? ""} maxLength={80} required /></Field>
            <SubmitButton size="sm">Save profile</SubmitButton>
          </ActionForm>
          <ActionForm action={changePasswordAction} className="space-y-3" resetOnOk>
            <Field label="Current password" htmlFor="cur-pw"><Input id="cur-pw" type="password" name="currentPassword" autoComplete="current-password" required /></Field>
            <Field label="New password" htmlFor="new-pw" hint="At least 10 characters with a letter and a number."><Input id="new-pw" type="password" name="newPassword" autoComplete="new-password" required /></Field>
            <SubmitButton size="sm" variant="secondary">Change password</SubmitButton>
          </ActionForm>
        </CardBody>
      </Card>

      <Card id="sessions" className="scroll-mt-20">
        <CardHeader title="Active sessions" description="Devices currently signed in to your account" action={sessions.length > 1 ? <form action={signOutOthersAction}><Button size="sm" variant="secondary">Sign out other sessions</Button></form> : undefined} />
        <ul className="divide-y divide-border">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <div className="min-w-0">
                <div className="truncate">{s.user_agent ? s.user_agent.slice(0, 90) : "Unknown device"}</div>
                <div className="text-xs text-fg-3">{s.ip ?? "unknown IP"} · signed in {formatDate(s.created_at)} · active {relativeTime(s.last_seen_at)}</div>
              </div>
              {s.id === ctx.user.sessionId ? <Badge tone="accent">This device</Badge> : <form action={revokeSessionAction.bind(null, s.id)}><Button size="sm" variant="ghost">Revoke</Button></form>}
            </li>
          ))}
        </ul>
      </Card>

      <Card id="data" className="scroll-mt-20 border-critical/30">
        <CardHeader title="Your data" />
        <CardBody className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2 text-sm text-fg-2">
            <h3 className="font-medium text-fg">Export</h3>
            <p>Download a JSON file with your profile, memberships, and the applications, snapshots (structured blueprints), changes and risks of organizations you belong to.</p>
            <a href="/api/account/export" className={buttonVariants({ variant: "secondary", size: "sm" })}>Download my data</a>
          </div>
          <ActionForm action={deleteAccountAction} className="space-y-3">
            <h3 className="text-sm font-medium">Delete account</h3>
            <p className="text-sm text-fg-2">Permanently deletes your account, your personal workspace and any organization where you are the only member. Organizations with other members must be handed over first.</p>
            <Field label="Password" htmlFor="del-pw"><Input id="del-pw" type="password" name="password" autoComplete="current-password" required /></Field>
            <Field label='Type "DELETE" to confirm' htmlFor="del-confirm"><Input id="del-confirm" name="confirm" autoComplete="off" required /></Field>
            <SubmitButton size="sm" variant="danger">Delete my account</SubmitButton>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
