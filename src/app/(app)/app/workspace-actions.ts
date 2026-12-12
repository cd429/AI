"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ORG_COOKIE, requireOrg, requirePermission, requireUser } from "@/lib/authz";
import { withSystem, withUser } from "@/lib/db";
import { audit } from "@/lib/audit";
import { hashPassword, randomToken, sha256, verifyPassword } from "@/lib/auth/crypto";
import { destroySession, SESSION_COOKIE } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email";
import { rateLimit } from "@/lib/rate-limit";
import { email as emailSchema, password as passwordSchema, uuid } from "@/lib/validation";
import { env } from "@/lib/env";
import { brand } from "@/config/brand";

export interface WsState {
  error?: string;
  ok?: string;
}

const ASSIGNABLE = ["admin", "developer", "analyst", "viewer"] as const;

// ---------------------------------------------------------------- organization

export async function updateOrgAction(_prev: WsState, formData: FormData): Promise<WsState> {
  const ctx = await requirePermission("org.manage").catch(() => null);
  if (!ctx) return { error: "Only owners and admins can rename the organization." };
  const name = z.string().trim().min(1).max(120).safeParse(formData.get("name"));
  if (!name.success) return { error: "Enter a name between 1 and 120 characters." };
  await withUser(ctx.user.id, async (tx) => {
    await tx.query("update organizations set name = $2 where id = $1", [ctx.org.id, name.data]);
    await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "organization.renamed", targetType: "organization", targetId: ctx.org.id });
  });
  revalidatePath("/app", "layout");
  return { ok: "Organization updated." };
}

/** Creates a new (non-personal) team organization owned by the current user. */
export async function createOrgAction(_prev: WsState, formData: FormData): Promise<WsState> {
  const user = await requireUser();
  const name = z.string().trim().min(1).max(120).safeParse(formData.get("name"));
  if (!name.success) return { error: "Enter a name between 1 and 120 characters." };
  if (!(await rateLimit(`org-create:${user.id}`, 5, 3600))) return { error: "Too many organizations created. Try again later." };
  const slug = `${name.data.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "team"}-${crypto.randomUUID().slice(0, 6)}`;
  const id = await withSystem(async (tx) => {
    const { rows } = await tx.query("insert into organizations (name, slug, is_personal, created_by) values ($1, $2, false, $3) returning id", [name.data, slug, user.id]);
    await tx.query("insert into organization_members (organization_id, user_id, role) values ($1, $2, 'owner')", [rows[0].id, user.id]);
    await tx.query("insert into subscriptions (organization_id, plan_id, status) values ($1, 'free', 'active')", [rows[0].id]);
    await audit(tx, { orgId: rows[0].id, actorId: user.id, action: "organization.created", targetType: "organization", targetId: rows[0].id });
    return rows[0].id as string;
  });
  (await cookies()).set(ORG_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: env.isProduction, path: "/", maxAge: 60 * 60 * 24 * 365 });
  redirect("/app/settings#team");
}

// ---------------------------------------------------------------- team

export async function inviteMemberAction(_prev: WsState, formData: FormData): Promise<WsState> {
  const ctx = await requirePermission("members.manage").catch(() => null);
  if (!ctx) return { error: "Only owners and admins can invite members." };
  if (ctx.org.isPersonal) return { error: "Personal workspaces cannot have members. Create a team organization first." };
  const email = emailSchema.safeParse(formData.get("email"));
  const role = z.enum(ASSIGNABLE).safeParse(formData.get("role"));
  if (!email.success) return { error: "Enter a valid email address." };
  if (!role.success) return { error: "Choose a role." };
  if (!(await rateLimit(`invite:${ctx.org.id}`, 20, 3600))) return { error: "Too many invitations. Try again later." };

  const token = randomToken();
  const result = await withUser(ctx.user.id, async (tx) => {
    const members = await tx.query("select count(*)::int as n from organization_members where organization_id = $1", [ctx.org.id]);
    const pending = await tx.query("select count(*)::int as n from organization_invitations where organization_id = $1 and accepted_at is null and revoked_at is null and expires_at > now()", [ctx.org.id]);
    if (members.rows[0].n + pending.rows[0].n >= ctx.plan.limits.members) return "limit";
    await tx.query(
      "update organization_invitations set revoked_at = now() where organization_id = $1 and email = $2 and accepted_at is null and revoked_at is null",
      [ctx.org.id, email.data],
    );
    await tx.query(
      "insert into organization_invitations (organization_id, email, role, token_hash, invited_by, expires_at) values ($1, $2, $3, $4, $5, now() + interval '7 days')",
      [ctx.org.id, email.data, role.data, sha256(token), ctx.user.id],
    );
    await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "member.invited", targetType: "invitation", metadata: { role: role.data } });
    return "ok";
  });
  if (result === "limit") return { error: `Your ${ctx.plan.name} plan allows ${ctx.plan.limits.members} member(s), including pending invitations.` };
  await sendEmail({
    to: email.data,
    subject: `You've been invited to ${ctx.org.name} on ${brand.name}`,
    text: `${ctx.user.displayName ?? ctx.user.email} invited you to join ${ctx.org.name} on ${brand.name} as ${role.data}.\n\nAccept the invitation (sign in or create an account with this email address first):\n${env.appUrl}/app/invite?token=${encodeURIComponent(token)}\n\nThis invitation expires in 7 days.`,
  });
  revalidatePath("/app/settings");
  return { ok: `Invitation sent to ${email.data}.` };
}

export async function revokeInvitationAction(invitationId: string) {
  const ctx = await requirePermission("members.manage");
  if (!uuid.safeParse(invitationId).success) return;
  await withUser(ctx.user.id, async (tx) => {
    await tx.query("update organization_invitations set revoked_at = now() where id = $1 and organization_id = $2", [invitationId, ctx.org.id]);
    await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "member.invitation_revoked", targetType: "invitation", targetId: invitationId });
  });
  revalidatePath("/app/settings");
}

export async function changeRoleAction(userId: string, formData: FormData) {
  const ctx = await requirePermission("members.manage");
  const role = z.enum(ASSIGNABLE).safeParse(formData.get("role"));
  if (!uuid.safeParse(userId).success || !role.success || userId === ctx.user.id) return;
  await withUser(ctx.user.id, async (tx) => {
    // Owners can only be changed by transferring ownership (not offered in the prototype).
    const r = await tx.query("update organization_members set role = $3 where organization_id = $1 and user_id = $2 and role <> 'owner'", [ctx.org.id, userId, role.data]);
    if (r.rowCount) await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "member.role_changed", targetType: "user", targetId: userId, metadata: { role: role.data } });
  });
  revalidatePath("/app/settings");
}

export async function removeMemberAction(userId: string) {
  const ctx = await requireOrg();
  if (!uuid.safeParse(userId).success) return;
  const self = userId === ctx.user.id;
  if (!self && !["owner", "admin"].includes(ctx.role)) return;
  if (self && ctx.org.isPersonal) return;
  await withUser(ctx.user.id, async (tx) => {
    const target = await tx.query("select role from organization_members where organization_id = $1 and user_id = $2", [ctx.org.id, userId]);
    if (!target.rows[0]) return;
    if (target.rows[0].role === "owner") {
      const owners = await tx.query("select count(*)::int as n from organization_members where organization_id = $1 and role = 'owner'", [ctx.org.id]);
      if (owners.rows[0].n <= 1) return; // never leave an organization without an owner
      if (!self && ctx.role !== "owner") return;
    }
    await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: self ? "member.left" : "member.removed", targetType: "user", targetId: userId });
    await tx.query("delete from organization_members where organization_id = $1 and user_id = $2", [ctx.org.id, userId]);
  });
  if (self) {
    (await cookies()).delete(ORG_COOKIE);
    redirect("/app");
  }
  revalidatePath("/app/settings");
}

export async function acceptInvitationAction(formData: FormData) {
  const user = await requireUser();
  const token = String(formData.get("token") ?? "");
  if (!token || token.length > 100) redirect("/app?invite=invalid");
  const orgId = await withSystem(async (tx) => {
    const { rows } = await tx.query(
      `update organization_invitations set accepted_at = now()
        where token_hash = $1 and accepted_at is null and revoked_at is null and expires_at > now() and email = $2
        returning organization_id, role`,
      [sha256(token), user.email],
    );
    if (!rows[0]) return null;
    await tx.query(
      "insert into organization_members (organization_id, user_id, role) values ($1, $2, $3) on conflict (organization_id, user_id) do nothing",
      [rows[0].organization_id, user.id, rows[0].role],
    );
    await audit(tx, { orgId: rows[0].organization_id, actorId: user.id, action: "member.joined", targetType: "user", targetId: user.id, metadata: { role: rows[0].role } });
    return rows[0].organization_id as string;
  });
  if (!orgId) redirect("/app/invite?error=1");
  (await cookies()).set(ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", secure: env.isProduction, path: "/", maxAge: 60 * 60 * 24 * 365 });
  redirect("/app");
}

// ---------------------------------------------------------------- account

export async function updateProfileAction(_prev: WsState, formData: FormData): Promise<WsState> {
  const user = await requireUser();
  const name = z.string().trim().min(1).max(80).safeParse(formData.get("displayName"));
  if (!name.success) return { error: "Enter a name between 1 and 80 characters." };
  await withSystem((tx) => tx.query("update users set display_name = $2 where id = $1", [user.id, name.data]));
  revalidatePath("/app", "layout");
  return { ok: "Profile updated." };
}

export async function changePasswordAction(_prev: WsState, formData: FormData): Promise<WsState> {
  const user = await requireUser();
  if (!(await rateLimit(`pw-change:${user.id}`, 5, 900))) return { error: "Too many attempts. Try again in 15 minutes." };
  const current = String(formData.get("currentPassword") ?? "");
  const next = passwordSchema.safeParse(formData.get("newPassword"));
  if (!next.success) return { error: next.error.issues[0]?.message ?? "Choose a stronger password." };
  const stored = await withSystem(async (tx) => (await tx.query("select password_hash from users where id = $1", [user.id])).rows[0]?.password_hash as string);
  if (!stored || !(await verifyPassword(current, stored))) return { error: "Your current password is incorrect." };
  const hash = await hashPassword(next.data);
  await withSystem(async (tx) => {
    await tx.query("update users set password_hash = $2 where id = $1", [user.id, hash]);
    // Sign out every other session; keep this one.
    await tx.query("delete from sessions where user_id = $1 and id <> $2", [user.id, user.sessionId]);
    await audit(tx, { orgId: null, actorId: user.id, action: "user.password_changed", targetType: "user", targetId: user.id });
  });
  return { ok: "Password changed. Other sessions were signed out." };
}

export async function revokeSessionAction(sessionId: string) {
  const user = await requireUser();
  if (!uuid.safeParse(sessionId).success) return;
  await withSystem((tx) => tx.query("delete from sessions where id = $1 and user_id = $2", [sessionId, user.id]));
  if (sessionId === user.sessionId) {
    (await cookies()).delete(SESSION_COOKIE);
    redirect("/login");
  }
  revalidatePath("/app/settings");
}

export async function signOutOthersAction() {
  const user = await requireUser();
  await withSystem((tx) => tx.query("delete from sessions where user_id = $1 and id <> $2", [user.id, user.sessionId]));
  revalidatePath("/app/settings");
}

/**
 * Deletes the user's account. Blocked while the user is the only owner of a
 * team organization that has other members. Personal workspaces (and team
 * organizations where the user is the sole member) are deleted with it.
 */
export async function deleteAccountAction(_prev: WsState, formData: FormData): Promise<WsState> {
  const user = await requireUser();
  if (!(await rateLimit(`delete-account:${user.id}`, 5, 900))) return { error: "Too many attempts. Try again later." };
  if (String(formData.get("confirm") ?? "") !== "DELETE") return { error: "Type DELETE to confirm." };
  const stored = await withSystem(async (tx) => (await tx.query("select password_hash from users where id = $1", [user.id])).rows[0]?.password_hash as string);
  if (!stored || !(await verifyPassword(String(formData.get("password") ?? ""), stored))) return { error: "Password is incorrect." };

  const blocked = await withSystem(async (tx) => {
    const { rows } = await tx.query(
      `select o.name from organization_members m join organizations o on o.id = m.organization_id
        where m.user_id = $1 and m.role = 'owner'
          and (select count(*) from organization_members x where x.organization_id = o.id and x.role = 'owner') = 1
          and (select count(*) from organization_members x where x.organization_id = o.id) > 1`,
      [user.id],
    );
    if (rows.length) return rows.map((r) => r.name as string);
    const subs = await tx.query(
      `select 1 from subscriptions s join organization_members m on m.organization_id = s.organization_id
        where m.user_id = $1 and m.role = 'owner' and s.stripe_subscription_id is not null and s.status in ('active','trialing','past_due')`,
      [user.id],
    );
    if (subs.rowCount) return ["an organization with an active paid subscription (cancel it in Billing first)"];
    const solo = await tx.query(
      `select m.organization_id from organization_members m
        where m.user_id = $1 and (select count(*) from organization_members x where x.organization_id = m.organization_id) = 1`,
      [user.id],
    );
    await audit(tx, { orgId: null, actorId: user.id, action: "user.deleted", targetType: "user", targetId: user.id, metadata: { organizationsDeleted: solo.rowCount } });
    for (const r of solo.rows) await tx.query("delete from organizations where id = $1", [r.organization_id]);
    await tx.query("delete from users where id = $1", [user.id]);
    return null;
  });
  if (blocked) return { error: `Transfer ownership or remove members first: ${blocked.join(", ")}.` };
  await destroySession();
  redirect("/?account=deleted");
}

// ---------------------------------------------------------------- notifications

export async function markNotificationReadAction(id: string) {
  const user = await requireUser();
  if (!uuid.safeParse(id).success) return;
  await withUser(user.id, (tx) => tx.query("update notifications set read_at = now() where id = $1 and user_id = $2 and read_at is null", [id, user.id]));
  revalidatePath("/app", "layout");
}
