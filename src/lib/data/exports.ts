import "server-only";
import type { Tx } from "../db";
import type { ChangeRecord } from "@/engine/delta";
import type { RiskRecord } from "@/engine/risk";
import type { ContextInput, ContextSectionId } from "@/engine/context";
import type { RecoveryInput } from "@/engine/recovery";
import type { ApplicationRow, ChangeRow, RiskRow, SnapshotRow } from "./apps";
import { listOwnership, listRisks } from "./apps";

export const toRiskRecord = (r: RiskRow): RiskRecord => ({
  key: r.risk_key,
  ruleId: r.rule_id,
  title: r.title,
  description: r.description,
  severity: r.severity,
  classification: r.classification as RiskRecord["classification"],
  evidence: r.evidence,
  recommendation: r.recommendation,
});

export const toChangeRecord = (c: ChangeRow): ChangeRecord => ({
  key: c.change_key,
  ruleId: c.rule_id,
  category: c.category as ChangeRecord["category"],
  severity: c.severity,
  title: c.title,
  before: c.before_value,
  after: c.after_value,
  evidence: c.evidence,
  impact: c.impact,
});

/** Changes that produced `snapshot` (i.e. compared with the snapshot before it). */
export async function changesInto(tx: Tx, appId: string, snapshotId: string): Promise<ChangeRecord[]> {
  const { rows } = await tx.query(
    `select * from application_changes where application_id = $1 and target_snapshot_id = $2
      order by array_position(array['critical','high','moderate','low','informational']::severity_level[], severity), title`,
    [appId, snapshotId],
  );
  return (rows as ChangeRow[]).map(toChangeRecord);
}

export async function buildContextInput(tx: Tx, app: ApplicationRow, snap: SnapshotRow, sections: ContextSectionId[]): Promise<ContextInput> {
  const risks = (await listRisks(tx, app.id)).filter((r) => r.status === "open").map(toRiskRecord);
  return {
    application: { name: app.name, description: app.description, productionUrl: app.production_url, instructions: app.context_instructions },
    snapshot: { id: snap.id, label: snap.label, createdAt: new Date(snap.created_at).toISOString() },
    blueprint: snap.blueprint,
    changes: await changesInto(tx, app.id, snap.id),
    risks,
    sections,
  };
}

export async function buildRecoveryInput(tx: Tx, app: ApplicationRow, snap: SnapshotRow): Promise<RecoveryInput> {
  const risks = (await listRisks(tx, app.id)).filter((r) => r.status === "open").map(toRiskRecord);
  const ownership = (await listOwnership(tx, app.id)).map((o) => ({
    serviceKey: o.service_key,
    accountOwner: o.account_owner,
    responsiblePerson: o.responsible_person,
    dashboardUrl: o.dashboard_url,
    billingResponsibility: o.billing_responsibility,
    renewalDate: o.renewal_date,
    supportContact: o.support_contact,
    recoveryNotes: o.recovery_notes,
    recoveryTestedAt: o.recovery_tested_at,
  }));
  return {
    application: { name: app.name, description: app.description, productionUrl: app.production_url, repositoryUrl: app.repository_url, primaryBranch: app.primary_branch, ownerName: app.owner_name },
    snapshot: { id: snap.id, label: snap.label, createdAt: new Date(snap.created_at).toISOString() },
    blueprint: snap.blueprint,
    ownership,
    risks,
  };
}
