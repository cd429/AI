-- Governance: role-based permissions, documented purpose, protected records, redaction, deletion workflow, retention.
-- Tenants are workspaces; every governed row carries workspace_id and every query filters on it.

ALTER TABLE memberships DROP CONSTRAINT IF EXISTS memberships_role_check;
ALTER TABLE memberships ADD CONSTRAINT memberships_role_check
  CHECK (role IN ('owner','admin','investigator','analyst','auditor','viewer','demo'));

ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS tenant_label text;

-- Purpose documented with each search / lookup and each audit event.
ALTER TABLE search_runs ADD COLUMN IF NOT EXISTS purpose text CHECK (purpose IS NULL OR char_length(purpose) BETWEEN 3 AND 300);
ALTER TABLE search_runs ADD COLUMN IF NOT EXISTS case_ref text CHECK (case_ref IS NULL OR char_length(case_ref) <= 80);
ALTER TABLE audit_events ADD COLUMN IF NOT EXISTS purpose text;
ALTER TABLE audit_events ADD COLUMN IF NOT EXISTS case_ref text;
ALTER TABLE audit_events ADD COLUMN IF NOT EXISTS role text;

-- Protected records: hidden from roles without the view-protected permission.
ALTER TABLE source_records ADD COLUMN IF NOT EXISTS protected boolean NOT NULL DEFAULT false;
ALTER TABLE source_records ADD COLUMN IF NOT EXISTS protected_reason text;
ALTER TABLE source_records ADD COLUMN IF NOT EXISTS redacted_fields text[] NOT NULL DEFAULT '{}';

-- Redaction log. The redacted value itself is not kept anywhere: redaction is irreversible by design.
CREATE TABLE record_redactions (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  record_id     text NOT NULL,
  field         text NOT NULL CHECK (field IN ('title','excerpt','location_label','canonical_url','publisher')),
  reason        text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 300),
  created_by    text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX record_redactions_ws ON record_redactions (workspace_id, created_at DESC);

-- Two-step deletion: request, then a different decision step (approve/reject), then execution.
CREATE TABLE deletion_requests (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  target_type   text NOT NULL CHECK (target_type IN ('record','search_run','board')),
  target_id     text NOT NULL,
  target_label  text,
  reason        text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 300),
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','executed','failed')),
  requested_by  text NOT NULL,
  requested_at  timestamptz NOT NULL DEFAULT now(),
  decided_by    text,
  decided_at    timestamptz,
  executed_at   timestamptz,
  result        text
);
CREATE INDEX deletion_requests_ws ON deletion_requests (workspace_id, status, requested_at DESC);
