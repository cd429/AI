import "server-only";
import type { Tx } from "../db";
import type { Blueprint } from "@/engine/types";

export interface ApplicationRow {
  id: string;
  organization_id: string;
  name: string;
  description: string;
  icon: string;
  production_url: string | null;
  repository_url: string | null;
  primary_branch: string;
  environment: string;
  owner_name: string | null;
  deployment_provider: string | null;
  database_provider: string | null;
  context_instructions: string;
  is_demo: boolean;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface SnapshotRow {
  id: string;
  application_id: string;
  sequence: number;
  source: string;
  label: string;
  commit_ref: string | null;
  archive_sha256: string;
  file_count: number;
  total_bytes: number;
  detector_version: string;
  blueprint: Blueprint;
  created_at: string;
}

export interface ChangeRow {
  id: string;
  base_snapshot_id: string;
  target_snapshot_id: string;
  change_key: string;
  category: string;
  severity: "informational" | "low" | "moderate" | "high" | "critical";
  rule_id: string;
  title: string;
  before_value: unknown;
  after_value: unknown;
  evidence: { path: string; excerpt?: string }[];
  impact: string;
  review_status: "new" | "acknowledged" | "reviewed";
  note: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface RiskRow {
  id: string;
  snapshot_id: string | null;
  rule_id: string;
  risk_key: string;
  title: string;
  description: string;
  severity: "informational" | "low" | "moderate" | "high" | "critical";
  classification: string;
  evidence: { path: string; excerpt?: string }[];
  recommendation: string;
  owner: string | null;
  status: "open" | "accepted" | "dismissed" | "resolved";
  status_reason: string | null;
  detected_at: string;
  resolved_at: string | null;
}

export interface OwnershipRow {
  service_key: string;
  account_owner: string | null;
  responsible_person: string | null;
  dashboard_url: string | null;
  billing_responsibility: string | null;
  renewal_date: string | null;
  support_contact: string | null;
  recovery_notes: string | null;
  recovery_tested_at: string | null;
  updated_at: string;
}

const APP_COLS = "id, organization_id, name, description, icon, production_url, repository_url, primary_branch, environment, owner_name, deployment_provider, database_provider, context_instructions, is_demo, status, created_at, updated_at";
const SNAP_COLS = "id, application_id, sequence, source, label, commit_ref, archive_sha256, file_count, total_bytes, detector_version, blueprint, created_at";

export async function listApplications(tx: Tx, orgId: string, opts: { includeArchived?: boolean } = {}) {
  const { rows } = await tx.query(
    `select ${APP_COLS.split(", ").map((c) => `a.${c}`).join(", ")},
            ls.id as last_snapshot_id, ls.created_at as last_scan_at, ls.label as last_snapshot_label,
            (ls.blueprint -> 'technologies') as technologies,
            (select count(*) from risk_findings r where r.application_id = a.id and r.status = 'open')::int as open_risks,
            (select count(*) from application_changes c where c.application_id = a.id and c.review_status = 'new')::int as unreviewed_changes,
            (select count(*) from repository_snapshots s where s.application_id = a.id)::int as snapshot_count
       from applications a
       left join lateral (select id, created_at, label, blueprint from repository_snapshots s where s.application_id = a.id order by sequence desc limit 1) ls on true
      where a.organization_id = $1 ${opts.includeArchived ? "" : "and a.status = 'active'"}
      order by a.status, a.updated_at desc`,
    [orgId],
  );
  return rows as (ApplicationRow & {
    last_snapshot_id: string | null;
    last_scan_at: string | null;
    last_snapshot_label: string | null;
    technologies: Blueprint["technologies"] | null;
    open_risks: number;
    unreviewed_changes: number;
    snapshot_count: number;
  })[];
}

export async function getApplication(tx: Tx, orgId: string, appId: string): Promise<ApplicationRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(appId)) return null;
  const { rows } = await tx.query(`select ${APP_COLS} from applications where id = $1 and organization_id = $2`, [appId, orgId]);
  return rows[0] ?? null;
}

export async function listSnapshots(tx: Tx, appId: string) {
  const { rows } = await tx.query(
    `select id, sequence, source, label, commit_ref, archive_sha256, file_count, total_bytes, detector_version, created_at,
            jsonb_array_length(blueprint -> 'technologies') as technology_count,
            jsonb_array_length(blueprint -> 'dependencies') as dependency_count
       from repository_snapshots where application_id = $1 order by sequence desc`,
    [appId],
  );
  return rows as (Omit<SnapshotRow, "blueprint" | "application_id"> & { technology_count: number; dependency_count: number })[];
}

export async function getSnapshot(tx: Tx, appId: string, snapshotId: string): Promise<SnapshotRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(snapshotId)) return null;
  const { rows } = await tx.query(`select ${SNAP_COLS} from repository_snapshots where id = $1 and application_id = $2`, [snapshotId, appId]);
  return rows[0] ?? null;
}

export async function latestSnapshots(tx: Tx, appId: string, n = 2): Promise<SnapshotRow[]> {
  const { rows } = await tx.query(`select ${SNAP_COLS} from repository_snapshots where application_id = $1 order by sequence desc limit $2`, [appId, n]);
  return rows;
}

export async function listChanges(tx: Tx, appId: string, baseId: string, targetId: string): Promise<ChangeRow[]> {
  const { rows } = await tx.query(
    `select * from application_changes where application_id = $1 and base_snapshot_id = $2 and target_snapshot_id = $3
      order by array_position(array['critical','high','moderate','low','informational']::severity_level[], severity), title`,
    [appId, baseId, targetId],
  );
  return rows;
}

export async function listRisks(tx: Tx, appId: string): Promise<RiskRow[]> {
  const { rows } = await tx.query(
    `select * from risk_findings where application_id = $1
      order by (status = 'open') desc, array_position(array['critical','high','moderate','low','informational']::severity_level[], severity), detected_at desc`,
    [appId],
  );
  return rows;
}

export async function listOwnership(tx: Tx, appId: string): Promise<OwnershipRow[]> {
  const { rows } = await tx.query(
    `select service_key, account_owner, responsible_person, dashboard_url, billing_responsibility, to_char(renewal_date, 'YYYY-MM-DD') as renewal_date,
            support_contact, recovery_notes, to_char(recovery_tested_at, 'YYYY-MM-DD') as recovery_tested_at, updated_at
       from service_ownership where application_id = $1`,
    [appId],
  );
  return rows;
}

export async function listReviews(tx: Tx, appId: string) {
  const { rows } = await tx.query("select finding_key, status, note, updated_at from finding_reviews where application_id = $1", [appId]);
  return new Map<string, { status: "user_confirmed" | "rejected"; note: string | null }>(rows.map((r) => [r.finding_key, { status: r.status, note: r.note }]));
}
