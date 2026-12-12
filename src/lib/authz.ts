import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { withUser } from "./db";
import { getSessionUser, type SessionUser } from "./auth/session";
import { getPlan, type Plan } from "@/config/plans";

export type Role = "owner" | "admin" | "developer" | "analyst" | "viewer";
export const ORG_COOKIE = "nx_org";

// What each role may do. Enforced here (server) and again by RLS (database).
export const PERMISSIONS = {
  "org.manage": ["owner", "admin"],
  "org.billing": ["owner"],
  "org.delete": ["owner"],
  "members.manage": ["owner", "admin"],
  "app.write": ["owner", "admin", "developer"],
  "app.delete": ["owner", "admin"],
  "scan.run": ["owner", "admin", "developer"],
  "review.write": ["owner", "admin", "developer", "analyst"],
  "export.create": ["owner", "admin", "developer", "analyst", "viewer"],
  "audit.read": ["owner", "admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export interface OrgContext {
  user: SessionUser;
  org: { id: string; name: string; slug: string; isPersonal: boolean };
  role: Role;
  plan: Plan;
  subscriptionStatus: string;
  memberships: { id: string; name: string; role: Role }[];
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

/**
 * Resolves the active organisation from the cookie, but only if the user is a
 * member; otherwise falls back to their first membership. Client-provided org
 * ids are never trusted without this check.
 */
export const requireOrg = cache(async (): Promise<OrgContext> => {
  const user = await requireUser();
  const jar = await cookies();
  const wanted = jar.get(ORG_COOKIE)?.value;
  const data = await withUser(user.id, async (tx) => {
    const { rows } = await tx.query(
      `select o.id, o.name, o.slug, o.is_personal, m.role, coalesce(s.plan_id, 'free') as plan_id, coalesce(s.status, 'active') as status
         from organization_members m
         join organizations o on o.id = m.organization_id
         left join subscriptions s on s.organization_id = o.id
        where m.user_id = $1
        order by o.is_personal desc, o.created_at`,
      [user.id],
    );
    return rows;
  });
  if (data.length === 0) redirect("/onboarding");
  const current = data.find((r) => r.id === wanted) ?? data[0];
  const entitled = ["active", "trialing", "past_due"].includes(current.status);
  return {
    user,
    org: { id: current.id, name: current.name, slug: current.slug, isPersonal: current.is_personal },
    role: current.role,
    plan: getPlan(entitled ? current.plan_id : "free"),
    subscriptionStatus: current.status,
    memberships: data.map((r) => ({ id: r.id, name: r.name, role: r.role })),
  };
});

export class ForbiddenError extends Error {
  constructor(message = "You do not have permission to do that.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export async function requirePermission(permission: Permission): Promise<OrgContext> {
  const ctx = await requireOrg();
  if (!can(ctx.role, permission)) throw new ForbiddenError();
  return ctx;
}

/** Central entitlement check: plan features come only from src/config/plans.ts. */
export function hasFeature(ctx: OrgContext, feature: keyof Plan["features"]): boolean {
  return ctx.plan.features[feature];
}

export async function requirePlatformAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (!user.isPlatformAdmin) redirect("/app");
  return user;
}
