"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/authz";
import { withSystem } from "@/lib/db";
import { audit } from "@/lib/audit";
import { uuid } from "@/lib/validation";

export async function setFlagAction(key: string, enabled: boolean) {
  const admin = await requirePlatformAdmin();
  if (!/^[a-z0-9_.]+$/.test(key)) return;
  await withSystem(async (tx) => {
    const r = await tx.query("update feature_flags set enabled = $2, updated_at = now() where key = $1", [key, enabled]);
    if (r.rowCount) await audit(tx, { orgId: null, actorId: admin.id, action: "admin.flag_changed", targetType: "feature_flag", targetId: key, metadata: { enabled } });
  });
  revalidatePath("/admin", "layout");
}

export async function suspendUserAction(userId: string, formData: FormData) {
  const admin = await requirePlatformAdmin();
  const reason = z.string().trim().min(3).max(300).safeParse(formData.get("reason"));
  if (!uuid.safeParse(userId).success || !reason.success || userId === admin.id) return;
  await withSystem(async (tx) => {
    await tx.query("update users set suspended_at = now(), suspended_reason = $2 where id = $1 and not is_platform_admin", [userId, reason.data]);
    await tx.query("delete from sessions where user_id = $1", [userId]);
    await audit(tx, { orgId: null, actorId: admin.id, action: "admin.user_suspended", targetType: "user", targetId: userId, metadata: { reason: reason.data } });
  });
  revalidatePath("/admin/users");
}

export async function unsuspendUserAction(userId: string) {
  const admin = await requirePlatformAdmin();
  if (!uuid.safeParse(userId).success) return;
  await withSystem(async (tx) => {
    await tx.query("update users set suspended_at = null, suspended_reason = null where id = $1", [userId]);
    await audit(tx, { orgId: null, actorId: admin.id, action: "admin.user_unsuspended", targetType: "user", targetId: userId });
  });
  revalidatePath("/admin/users");
}

export async function closeSupportAction(id: string) {
  const admin = await requirePlatformAdmin();
  if (!uuid.safeParse(id).success) return;
  await withSystem(async (tx) => {
    await tx.query("update support_requests set status = 'closed' where id = $1", [id]);
    await audit(tx, { orgId: null, actorId: admin.id, action: "admin.support_closed", targetType: "support_request", targetId: id });
  });
  revalidatePath("/admin/support");
}
