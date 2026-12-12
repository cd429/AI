"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withUser } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePermission, ForbiddenError } from "@/lib/authz";
import { applicationSchema, fieldErrors, ownershipSchema, uuid } from "@/lib/validation";
import { ingestSnapshot, recomputeRisks } from "@/lib/data/scans";
import { DEMO_SNAPSHOTS } from "@/demo/snapshots.generated";

export interface ActionState {
  error?: string;
  ok?: string;
  fields?: Record<string, string>;
}

function appFields(formData: FormData) {
  return applicationSchema.safeParse({
    name: formData.get("name") ?? "",
    description: formData.get("description") ?? "",
    icon: formData.get("icon") ?? "box",
    productionUrl: formData.get("productionUrl") ?? "",
    repositoryUrl: formData.get("repositoryUrl") ?? "",
    primaryBranch: formData.get("primaryBranch") || "main",
    environment: formData.get("environment") || "production",
    ownerName: formData.get("ownerName") ?? "",
    deploymentProvider: formData.get("deploymentProvider") ?? "",
    databaseProvider: formData.get("databaseProvider") ?? "",
    contextInstructions: formData.get("contextInstructions") ?? "",
  });
}

async function countActiveApps(userId: string, orgId: string) {
  return withUser(userId, async (tx) => (await tx.query("select count(*)::int as n from applications where organization_id = $1 and status = 'active' and not is_demo", [orgId])).rows[0].n as number);
}

export async function createApplicationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePermission("app.write").catch(() => null);
  if (!ctx) return { error: "Your role cannot create applications." };
  const parsed = appFields(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  if ((await countActiveApps(ctx.user.id, ctx.org.id)) >= ctx.plan.limits.applications) {
    return { error: `Your ${ctx.plan.name} plan includes ${ctx.plan.limits.applications} application${ctx.plan.limits.applications === 1 ? "" : "s"}. Archive one or upgrade in Billing.` };
  }
  const v = parsed.data;
  const id = await withUser(ctx.user.id, async (tx) => {
    const { rows } = await tx.query(
      `insert into applications (organization_id, name, description, icon, production_url, repository_url, primary_branch, environment, owner_name, deployment_provider, database_provider, context_instructions, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
      [ctx.org.id, v.name, v.description, v.icon, v.productionUrl, v.repositoryUrl, v.primaryBranch, v.environment, v.ownerName, v.deploymentProvider, v.databaseProvider, v.contextInstructions, ctx.user.id],
    );
    await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "application.created", targetType: "application", targetId: rows[0].id, metadata: { name: v.name } });
    return rows[0].id as string;
  });
  revalidatePath("/app", "layout");
  redirect(`/app/applications/${id}`);
}

export async function updateApplicationAction(appId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePermission("app.write").catch(() => null);
  if (!ctx) return { error: "Your role cannot edit applications." };
  if (!uuid.safeParse(appId).success) return { error: "Invalid application." };
  const parsed = appFields(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const v = parsed.data;
  const updated = await withUser(ctx.user.id, async (tx) => {
    const r = await tx.query(
      `update applications set name=$3, description=$4, icon=$5, production_url=$6, repository_url=$7, primary_branch=$8, environment=$9, owner_name=$10, deployment_provider=$11, database_provider=$12, context_instructions=$13
        where id = $1 and organization_id = $2`,
      [appId, ctx.org.id, v.name, v.description, v.icon, v.productionUrl, v.repositoryUrl, v.primaryBranch, v.environment, v.ownerName, v.deploymentProvider, v.databaseProvider, v.contextInstructions],
    );
    if (r.rowCount) {
      await recomputeRisks(tx, ctx.org.id, appId);
      await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "application.updated", targetType: "application", targetId: appId });
    }
    return r.rowCount;
  });
  if (!updated) return { error: "Application not found." };
  revalidatePath(`/app/applications/${appId}`, "layout");
  return { ok: "Saved." };
}

export async function setArchivedAction(appId: string, archived: boolean) {
  const ctx = await requirePermission("app.write");
  if (!uuid.safeParse(appId).success) throw new ForbiddenError("Invalid application.");
  if (!archived && (await countActiveApps(ctx.user.id, ctx.org.id)) >= ctx.plan.limits.applications) {
    throw new ForbiddenError(`Your plan's application limit has been reached.`);
  }
  await withUser(ctx.user.id, async (tx) => {
    await tx.query("update applications set status = $3, archived_at = $4 where id = $1 and organization_id = $2", [appId, ctx.org.id, archived ? "archived" : "active", archived ? new Date() : null]);
    await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: archived ? "application.archived" : "application.restored", targetType: "application", targetId: appId });
  });
  revalidatePath("/app", "layout");
  redirect(archived ? "/app/applications" : `/app/applications/${appId}`);
}

export async function deleteApplicationAction(appId: string) {
  const ctx = await requirePermission("app.delete");
  if (!uuid.safeParse(appId).success) throw new ForbiddenError("Invalid application.");
  await withUser(ctx.user.id, async (tx) => {
    const r = await tx.query("delete from applications where id = $1 and organization_id = $2 returning name", [appId, ctx.org.id]);
    if (r.rowCount) await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "application.deleted", targetType: "application", targetId: appId, metadata: { name: r.rows[0].name } });
  });
  revalidatePath("/app", "layout");
  redirect("/app/applications");
}

/** Creates the synthetic SHIFTZULU Demo application and analyses both snapshots with the real engine. */
export async function loadDemoAction(): Promise<void> {
  const ctx = await requirePermission("app.write");
  const existing = await withUser(ctx.user.id, async (tx) => (await tx.query("select id from applications where organization_id = $1 and is_demo and status = 'active' limit 1", [ctx.org.id])).rows[0]?.id as string | undefined);
  if (existing) redirect(`/app/applications/${existing}`);
  const id = await withUser(ctx.user.id, async (tx) => {
    const { rows } = await tx.query(
      `insert into applications (organization_id, name, description, icon, repository_url, primary_branch, environment, deployment_provider, database_provider, is_demo, created_by)
       values ($1, 'SHIFTZULU Demo', 'SYNTHETIC DEMONSTRATION DATA. A fictional security-shift scheduling SaaS used to show NEXAVRYN. Not a real product.', 'shield', null, 'main', 'production', 'Vercel', 'Supabase', true, $2) returning id`,
      [ctx.org.id, ctx.user.id],
    );
    await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "demo.loaded", targetType: "application", targetId: rows[0].id });
    return rows[0].id as string;
  });
  await ingestSnapshot(ctx, { appId: id, label: "Snapshot A — initial application (synthetic)", source: "demo", files: DEMO_SNAPSHOTS["snapshot-a"], commitRef: "demo-a" });
  await ingestSnapshot(ctx, { appId: id, label: "Snapshot B — incident reporting module (synthetic)", source: "demo", files: DEMO_SNAPSHOTS["snapshot-b"], commitRef: "demo-b" });
  revalidatePath("/app", "layout");
  redirect(`/app/applications/${id}`);
}

export async function saveOwnershipAction(appId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePermission("app.write").catch(() => null);
  if (!ctx) return { error: "Your role cannot edit ownership records." };
  if (!uuid.safeParse(appId).success) return { error: "Invalid application." };
  const parsed = ownershipSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const v = parsed.data;
  await withUser(ctx.user.id, async (tx) => {
    const app = await tx.query("select 1 from applications where id = $1 and organization_id = $2", [appId, ctx.org.id]);
    if (!app.rowCount) throw new ForbiddenError();
    await tx.query(
      `insert into service_ownership (organization_id, application_id, service_key, account_owner, responsible_person, dashboard_url, billing_responsibility, renewal_date, support_contact, recovery_notes, recovery_tested_at, updated_by, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now())
       on conflict (application_id, service_key) do update set account_owner=excluded.account_owner, responsible_person=excluded.responsible_person, dashboard_url=excluded.dashboard_url,
         billing_responsibility=excluded.billing_responsibility, renewal_date=excluded.renewal_date, support_contact=excluded.support_contact, recovery_notes=excluded.recovery_notes,
         recovery_tested_at=excluded.recovery_tested_at, updated_by=excluded.updated_by, updated_at=now()`,
      [ctx.org.id, appId, v.serviceKey, v.accountOwner, v.responsiblePerson, v.dashboardUrl, v.billingResponsibility, v.renewalDate, v.supportContact, v.recoveryNotes, v.recoveryTestedAt, ctx.user.id],
    );
    await recomputeRisks(tx, ctx.org.id, appId);
    await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "ownership.updated", targetType: "application", targetId: appId, metadata: { service: v.serviceKey } });
  });
  revalidatePath(`/app/applications/${appId}`, "layout");
  return { ok: "Ownership saved." };
}

export async function reviewFindingAction(appId: string, findingKey: string, status: "user_confirmed" | "rejected" | "clear") {
  const ctx = await requirePermission("review.write");
  if (!uuid.safeParse(appId).success || !/^tech:[a-z0-9_]{1,100}$/.test(findingKey)) throw new ForbiddenError("Invalid finding.");
  await withUser(ctx.user.id, async (tx) => {
    const app = await tx.query("select 1 from applications where id = $1 and organization_id = $2", [appId, ctx.org.id]);
    if (!app.rowCount) throw new ForbiddenError();
    if (status === "clear") await tx.query("delete from finding_reviews where application_id = $1 and finding_key = $2", [appId, findingKey]);
    else
      await tx.query(
        `insert into finding_reviews (organization_id, application_id, finding_key, status, reviewed_by) values ($1,$2,$3,$4,$5)
         on conflict (application_id, finding_key) do update set status = excluded.status, reviewed_by = excluded.reviewed_by, updated_at = now()`,
        [ctx.org.id, appId, findingKey, status, ctx.user.id],
      );
    await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "finding.reviewed", targetType: "application", targetId: appId, metadata: { findingKey, status } });
  });
  revalidatePath(`/app/applications/${appId}`, "layout");
}

export async function reviewChangeAction(appId: string, changeId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePermission("review.write").catch(() => null);
  if (!ctx) return { error: "Your role cannot review changes." };
  const status = String(formData.get("status") ?? "");
  const note = String(formData.get("note") ?? "").slice(0, 4000);
  if (!["new", "acknowledged", "reviewed"].includes(status) || !uuid.safeParse(changeId).success) return { error: "Invalid input." };
  await withUser(ctx.user.id, async (tx) => {
    const r = await tx.query(
      "update application_changes set review_status = $3, note = nullif($4, ''), reviewed_by = $5, reviewed_at = now() where id = $1 and application_id = $2 and organization_id = $6",
      [changeId, appId, status, note, ctx.user.id, ctx.org.id],
    );
    if (!r.rowCount) throw new ForbiddenError();
    await recomputeRisks(tx, ctx.org.id, appId);
    await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "change.reviewed", targetType: "change", targetId: changeId, metadata: { status } });
  });
  revalidatePath(`/app/applications/${appId}`, "layout");
  return { ok: "Saved." };
}

export async function updateRiskAction(appId: string, riskId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePermission("review.write").catch(() => null);
  if (!ctx) return { error: "Your role cannot update risks." };
  const status = String(formData.get("status") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 2000);
  const owner = String(formData.get("owner") ?? "").trim().slice(0, 120);
  if (!["open", "accepted", "dismissed", "resolved"].includes(status) || !uuid.safeParse(riskId).success) return { error: "Invalid input." };
  if (status !== "open" && reason.length < 3) return { fields: { reason: "Document a reason for this decision." } };
  await withUser(ctx.user.id, async (tx) => {
    const r = await tx.query(
      `update risk_findings set status = $3, status_reason = nullif($4,''), owner = nullif($5,''), resolved_at = case when $3 = 'resolved' then now() else null end, updated_at = now()
        where id = $1 and application_id = $2 and organization_id = $6`,
      [riskId, appId, status, reason, owner, ctx.org.id],
    );
    if (!r.rowCount) throw new ForbiddenError();
    await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "risk.updated", targetType: "risk", targetId: riskId, metadata: { status } });
  });
  revalidatePath(`/app/applications/${appId}`, "layout");
  return { ok: "Saved." };
}

export async function reportRiskAction(appId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePermission("review.write").catch(() => null);
  if (!ctx) return { error: "Your role cannot add risks." };
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const severity = String(formData.get("severity") ?? "moderate");
  if (title.length < 3 || title.length > 200) return { fields: { title: "Enter a title (3–200 characters)." } };
  if (description.length > 4000) return { fields: { description: "Keep the description under 4,000 characters." } };
  if (!["informational", "low", "moderate", "high", "critical"].includes(severity)) return { error: "Invalid severity." };
  await withUser(ctx.user.id, async (tx) => {
    const app = await tx.query("select 1 from applications where id = $1 and organization_id = $2", [appId, ctx.org.id]);
    if (!app.rowCount) throw new ForbiddenError();
    await tx.query(
      `insert into risk_findings (organization_id, application_id, rule_id, risk_key, title, description, severity, classification, recommendation, owner)
       values ($1,$2,'user.reported',$3,$4,$5,$6,'user_reported','',$7)`,
      [ctx.org.id, appId, `user:${crypto.randomUUID()}`, title, description || "Reported by a team member.", severity, ctx.user.displayName ?? ctx.user.email],
    );
    await audit(tx, { orgId: ctx.org.id, actorId: ctx.user.id, action: "risk.reported", targetType: "application", targetId: appId });
  });
  revalidatePath(`/app/applications/${appId}/risks`);
  return { ok: "Risk added." };
}

export async function saveLayoutAction(appId: string, positions: Record<string, { x: number; y: number }>) {
  const ctx = await requirePermission("review.write");
  if (!uuid.safeParse(appId).success) throw new ForbiddenError();
  const clean: Record<string, { x: number; y: number }> = {};
  for (const [k, p] of Object.entries(positions).slice(0, 300)) {
    if (k.length <= 120 && Number.isFinite(p?.x) && Number.isFinite(p?.y)) clean[k] = { x: Math.round(p.x), y: Math.round(p.y) };
  }
  await withUser(ctx.user.id, async (tx) => {
    const app = await tx.query("select 1 from applications where id = $1 and organization_id = $2", [appId, ctx.org.id]);
    if (!app.rowCount) throw new ForbiddenError();
    await tx.query(
      `insert into architecture_layouts (application_id, organization_id, positions, updated_by, updated_at) values ($1,$2,$3,$4,now())
       on conflict (application_id) do update set positions = excluded.positions, updated_by = excluded.updated_by, updated_at = now()`,
      [appId, ctx.org.id, JSON.stringify(clean), ctx.user.id],
    );
  });
}

export async function resetLayoutAction(appId: string) {
  const ctx = await requirePermission("review.write");
  if (!uuid.safeParse(appId).success) throw new ForbiddenError();
  await withUser(ctx.user.id, (tx) => tx.query("delete from architecture_layouts where application_id = $1 and organization_id = $2", [appId, ctx.org.id]));
  revalidatePath(`/app/applications/${appId}/architecture`);
}

