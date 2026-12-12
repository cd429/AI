"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser, ORG_COOKIE } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { uuid } from "@/lib/validation";

export async function switchOrgAction(formData: FormData) {
  const user = await requireUser();
  const id = uuid.safeParse(formData.get("orgId"));
  if (!id.success) return;
  const member = await withUser(user.id, async (tx) => (await tx.query("select 1 from organization_members where organization_id = $1 and user_id = $2", [id.data, user.id])).rowCount);
  if (!member) return;
  (await cookies()).set(ORG_COOKIE, id.data, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  redirect("/app");
}

export async function markAllNotificationsReadAction() {
  const user = await requireUser();
  await withUser(user.id, (tx) => tx.query("update notifications set read_at = now() where user_id = $1 and read_at is null", [user.id]));
  revalidatePath("/app", "layout");
}
