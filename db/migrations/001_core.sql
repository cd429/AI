-- MERIDIAN core schema. PostgreSQL 16 + PostGIS 3.5 + pg_trgm.
-- All times are timestamptz (stored UTC). IDs are opaque text with type prefixes.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------- Identity / workspaces ----------
CREATE TABLE users (
  id            text PRIMARY KEY,
  display_name  text NOT NULL,
  role          text NOT NULL CHECK (role IN ('owner','demo')),
  password_hash text,               -- scrypt; null for demo evaluator
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workspaces (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  mode        text NOT NULL CHECK (mode IN ('demo','public-research')),
  synthetic   boolean NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK ((mode = 'demo') = synthetic)
);

CREATE TABLE memberships (
  user_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  role         text NOT NULL CHECK (role IN ('owner','viewer','demo')),
  PRIMARY KEY (user_id, workspace_id)
);

CREATE TABLE sessions (
  id           text PRIMARY KEY,          -- sha256 of the cookie token
  user_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token   text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires_at);

CREATE TABLE settings (
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  key          text NOT NULL,
  value        jsonb NOT NULL,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, key)
);

-- ---------- Sources ----------
CREATE TABLE source_configs (
  workspace_id      text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_id         text NOT NULL,
  enabled           boolean NOT NULL DEFAULT false,
  approved_at       timestamptz,
  approved_by       text,
  rights_version    text,
  simulated_outage  boolean NOT NULL DEFAULT false,   -- demo workspace only (enforced in code + check below)
  last_attempt_at   timestamptz,
  last_success_at   timestamptz,
  newest_upstream_at timestamptz,
  last_status       text NOT NULL DEFAULT 'awaiting',
  last_error_code   text,
  last_error_msg    text,
  item_count        integer NOT NULL DEFAULT 0,
  consecutive_failures integer NOT NULL DEFAULT 0,
  next_eligible_at  timestamptz,
  etag              text,
  last_modified     text,
  updated_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, source_id)
);

CREATE TABLE connector_runs (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_id     text NOT NULL,
  trigger       text NOT NULL CHECK (trigger IN ('schedule','manual','search','test')),
  status        text NOT NULL CHECK (status IN ('running','complete','partial','error','rate-limited','cancelled','denied','timeout','not-modified')),
  started_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz,
  fetched       integer NOT NULL DEFAULT 0,
  inserted      integer NOT NULL DEFAULT 0,
  updated       integer NOT NULL DEFAULT 0,
  unchanged     integer NOT NULL DEFAULT 0,
  quarantined   integer NOT NULL DEFAULT 0,
  error_code    text,
  error_msg     text
);
CREATE INDEX connector_runs_src ON connector_runs(workspace_id, source_id, started_at DESC);

-- Durable job table with leases, retries, idempotency.
CREATE TABLE jobs (
  id              text PRIMARY KEY,
  workspace_id    text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  type            text NOT NULL,
  payload         jsonb NOT NULL DEFAULT '{}',
  status          text NOT NULL CHECK (status IN ('queued','running','done','failed','cancelled','dead')),
  idempotency_key text UNIQUE,
  attempts        integer NOT NULL DEFAULT 0,
  max_attempts    integer NOT NULL DEFAULT 3,
  run_after       timestamptz NOT NULL DEFAULT now(),
  lease_owner     text,
  lease_until     timestamptz,
  result          jsonb,
  error           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_ready ON jobs(status, run_after);

-- ---------- Records / versions ----------
CREATE TABLE source_records (
  id                  text PRIMARY KEY,
  workspace_id        text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_id           text NOT NULL,
  external_id         text NOT NULL,
  canonical_url       text,
  publisher           text NOT NULL,
  source_type         text NOT NULL CHECK (source_type IN ('official','publisher','community','reference','authorized-document','analyst-note')),
  syndication_group   text,               -- copies of one original share a group key
  original_record_id  text,               -- when this record is a syndicated copy
  title               text NOT NULL,
  excerpt             text,               -- permitted excerpt only; null = metadata-only
  language            text NOT NULL DEFAULT 'en',
  category            text NOT NULL,
  published_at        timestamptz,
  source_updated_at   timestamptz,
  first_retrieved_at  timestamptz NOT NULL,
  last_seen_at        timestamptz NOT NULL,
  occurred_start      timestamptz,
  occurred_end        timestamptz,
  occurred_precision  text NOT NULL CHECK (occurred_precision IN ('exact','approximate','date','published-only','unknown')),
  source_timezone     text,
  original_time_text  text,
  location_type       text NOT NULL CHECK (location_type IN ('exact-site','approximate','affected-area','admin-area','country','mentioned','unlocated')),
  location_label      text,
  location_support    text,
  precision_m         integer,
  geom                geometry(Geometry, 4326),
  evidence_state      text NOT NULL CHECK (evidence_state IN ('reported','corroborated','disputed','corrected','retracted','unverified')),
  record_status       text NOT NULL DEFAULT 'current' CHECK (record_status IN ('current','superseded','retracted','withdrawn')),
  corrects_record_id  text,
  severity            text NOT NULL DEFAULT 'unassessed',
  severity_basis      text,
  current_version     integer NOT NULL DEFAULT 1,
  content_hash        text,
  rights              jsonb NOT NULL DEFAULT '{}',
  raw_meta            jsonb NOT NULL DEFAULT '{}',
  synthetic           boolean NOT NULL DEFAULT false,
  search_tsv          tsvector GENERATED ALWAYS AS (
                         setweight(to_tsvector('english', coalesce(title,'')), 'A') ||
                         setweight(to_tsvector('english', coalesce(publisher,'')), 'C') ||
                         setweight(to_tsvector('english', coalesce(location_label,'')), 'B') ||
                         setweight(to_tsvector('english', coalesce(excerpt,'')), 'B')) STORED,
  UNIQUE (workspace_id, source_id, external_id),
  CHECK (geom IS NULL OR ST_IsValid(geom)),
  CHECK (location_type <> 'unlocated' OR geom IS NULL)
);
CREATE INDEX source_records_tsv ON source_records USING gin(search_tsv);
CREATE INDEX source_records_title_trgm ON source_records USING gin(title gin_trgm_ops);
CREATE INDEX source_records_geom ON source_records USING gist(geom);
CREATE INDEX source_records_ws_time ON source_records(workspace_id, occurred_start DESC NULLS LAST);
CREATE INDEX source_records_ws_pub ON source_records(workspace_id, published_at DESC NULLS LAST);
CREATE INDEX source_records_ws_src ON source_records(workspace_id, source_id);
CREATE INDEX source_records_url ON source_records(workspace_id, canonical_url);

CREATE TABLE source_versions (
  id            text PRIMARY KEY,
  record_id     text NOT NULL REFERENCES source_records(id) ON DELETE CASCADE,
  version       integer NOT NULL,
  title         text NOT NULL,
  excerpt       text,
  content_hash  text,
  retrieved_at  timestamptz NOT NULL,
  change_note   text,
  UNIQUE (record_id, version)
);

CREATE TABLE quarantine (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_id     text NOT NULL,
  reason        text NOT NULL,
  sample        text,                      -- truncated, sanitized
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ---------- Events / evidence / links ----------
CREATE TABLE events (
  id                 text PRIMARY KEY,
  workspace_id       text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  event_type         text NOT NULL,
  title              text NOT NULL,
  summary            text,
  occurred_start     timestamptz,
  occurred_end       timestamptz,
  occurred_precision text NOT NULL,
  location_type      text NOT NULL,
  location_label     text,
  geom               geometry(Geometry, 4326),
  state              text NOT NULL CHECK (state IN ('reported','corroborated','disputed','corrected','unverified')),
  severity           text NOT NULL DEFAULT 'unassessed',
  severity_basis     text,
  review_status      text NOT NULL DEFAULT 'unreviewed' CHECK (review_status IN ('unreviewed','reviewed')),
  grouping_method    text NOT NULL,
  grouping_rationale text NOT NULL,
  version            integer NOT NULL DEFAULT 1,
  synthetic          boolean NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_geom ON events USING gist(geom);
CREATE INDEX events_ws_time ON events(workspace_id, occurred_start DESC NULLS LAST);

CREATE TABLE event_evidence (
  event_id   text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  record_id  text NOT NULL REFERENCES source_records(id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('supports','disputes','context','duplicate','corrects','retracted')),
  rationale  text NOT NULL,
  method     text NOT NULL CHECK (method IN ('fixture','deterministic','analyst')),
  PRIMARY KEY (event_id, record_id)
);

CREATE TABLE claims (
  id            text PRIMARY KEY,
  event_id      text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  statement     text NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('reported','corroborated','summary','inference','unknown')),
  supports      text[] NOT NULL DEFAULT '{}',   -- source_record ids
  conflicts     text[] NOT NULL DEFAULT '{}',
  review        text NOT NULL CHECK (review IN ('supported','needs-review','insufficient')),
  status        text NOT NULL DEFAULT 'current' CHECK (status IN ('current','superseded')),
  superseded_by text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE links (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  from_type     text NOT NULL CHECK (from_type IN ('event','record','source','topic','place','organization','notebook-item')),
  from_id       text NOT NULL,
  to_type       text NOT NULL CHECK (to_type IN ('event','record','source','topic','place','organization','notebook-item')),
  to_id         text NOT NULL,
  rel           text NOT NULL CHECK (rel IN ('reported-by','issued-by','mentions','supports','contradicts','duplicate-of','publicly-attributed-to','related-topic','located-in','cites','corrects')),
  evidence_record_id text REFERENCES source_records(id) ON DELETE CASCADE,
  rationale     text NOT NULL,
  method        text NOT NULL CHECK (method IN ('fixture','deterministic','analyst')),
  reviewed      boolean NOT NULL DEFAULT false,
  notebook_id   text,                          -- non-null = private notebook-scoped edge
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (evidence_record_id IS NOT NULL OR method = 'analyst')
);
CREATE INDEX links_ws ON links(workspace_id);

-- ---------- Search ----------
CREATE TABLE search_runs (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  idempotency_key text UNIQUE,
  plan          jsonb NOT NULL,
  plan_hash     text NOT NULL,
  status        text NOT NULL CHECK (status IN ('queued','running','partial','complete','cancelled','failed')),
  snapshot_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz,
  hit_count     integer NOT NULL DEFAULT 0
);

CREATE TABLE search_source_outcomes (
  run_id       text NOT NULL REFERENCES search_runs(id) ON DELETE CASCADE,
  source_id    text NOT NULL,
  status       text NOT NULL,
  returned     integer NOT NULL DEFAULT 0,
  accepted     integer NOT NULL DEFAULT 0,
  excluded     integer NOT NULL DEFAULT 0,
  grouped      integer NOT NULL DEFAULT 0,
  reason       text,
  scope_note   text,
  checked_at   timestamptz,
  newest_upstream_at timestamptz,
  PRIMARY KEY (run_id, source_id)
);

CREATE TABLE search_hits (
  run_id     text NOT NULL REFERENCES search_runs(id) ON DELETE CASCADE,
  record_id  text NOT NULL REFERENCES source_records(id) ON DELETE CASCADE,
  rank       integer NOT NULL,
  score      double precision NOT NULL,
  why        jsonb NOT NULL DEFAULT '[]',
  group_key  text,
  PRIMARY KEY (run_id, record_id)
);

CREATE TABLE saved_queries (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name          text NOT NULL,
  query         jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE saved_views (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name          text NOT NULL,
  view          jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE match_feedback (
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  saved_query_id text,
  record_id     text NOT NULL,
  useful        boolean NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, record_id)
);

-- ---------- Notebooks ----------
CREATE TABLE notebooks (
  id               text PRIMARY KEY,
  workspace_id     text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title            text NOT NULL,
  purpose          text NOT NULL,
  scope_note       text,
  classification   text NOT NULL DEFAULT 'non-sensitive' CHECK (classification = 'non-sensitive'),
  entitlement_ack  boolean NOT NULL CHECK (entitlement_ack),
  retention_days   integer,
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  version          integer NOT NULL DEFAULT 1,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE attachments (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  notebook_id   text NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
  filename      text NOT NULL,          -- sanitized display name
  mime          text NOT NULL,
  size_bytes    integer NOT NULL,
  sha256        text NOT NULL,
  storage_key   text NOT NULL,          -- opaque file name inside DATA_DIR/attachments
  text_preview  text,                   -- derived, sanitized
  provenance    text,
  user_supplied_time text,
  status        text NOT NULL CHECK (status IN ('accepted','quarantined')),
  quarantine_reason text,
  imported_by   text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notebook_items (
  id            text PRIMARY KEY,
  notebook_id   text NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
  record_id     text REFERENCES source_records(id) ON DELETE SET NULL,
  record_version integer,
  attachment_id text REFERENCES attachments(id) ON DELETE CASCADE,
  tags          text[] NOT NULL DEFAULT '{}',
  added_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (record_id IS NOT NULL OR attachment_id IS NOT NULL)
);
CREATE UNIQUE INDEX notebook_items_record ON notebook_items(notebook_id, record_id) WHERE record_id IS NOT NULL;

CREATE TABLE notes (
  id            text PRIMARY KEY,
  notebook_id   text NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
  label         text NOT NULL CHECK (label IN ('user-observed','source-reports','confirmed','disputed','inferred','unresolved')),
  body          text NOT NULL,
  supporting    text[] NOT NULL DEFAULT '{}',   -- notebook_item ids
  occurred_at   timestamptz,
  occurred_precision text,
  version       integer NOT NULL DEFAULT 1,
  history       jsonb NOT NULL DEFAULT '[]',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE review_tasks (
  id            text PRIMARY KEY,
  notebook_id   text NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
  text          text NOT NULL,
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  resolution_item_id text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz
);

-- ---------- Watch rules / alerts ----------
CREATE TABLE watch_rules (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  idempotency_key text UNIQUE,
  name          text NOT NULL,
  rule          jsonb NOT NULL,
  status        text NOT NULL CHECK (status IN ('active','paused')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_evaluated_at timestamptz
);

CREATE TABLE alerts (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  rule_id       text NOT NULL REFERENCES watch_rules(id) ON DELETE CASCADE,
  dedup_key     text NOT NULL UNIQUE,
  event_id      text REFERENCES events(id) ON DELETE CASCADE,
  record_id     text REFERENCES source_records(id) ON DELETE CASCADE,
  why           text NOT NULL,
  status        text NOT NULL DEFAULT 'new' CHECK (status IN ('new','seen','acknowledged','snoozed','withdrawn')),
  snoozed_until timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ---------- Reports ----------
CREATE TABLE reports (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  notebook_id   text REFERENCES notebooks(id) ON DELETE SET NULL,
  kind          text NOT NULL CHECK (kind IN ('digest','geographic','comparison','notebook','custom')),
  title         text NOT NULL,
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','reviewed-by-owner','exported')),
  current_version integer NOT NULL DEFAULT 1,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE report_versions (
  id            text PRIMARY KEY,
  report_id     text NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  version       integer NOT NULL,
  content       jsonb NOT NULL,          -- structured sections + claims
  snapshot_at   timestamptz NOT NULL,
  source_versions jsonb NOT NULL,        -- {record_id: version}
  provider      text NOT NULL,
  review_note   text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (report_id, version)
);

CREATE TABLE exports (
  id            text PRIMARY KEY,
  report_id     text NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  version       integer NOT NULL,
  format        text NOT NULL CHECK (format IN ('md','pdf','json','csv','html')),
  sha256        text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ---------- Model / audit ----------
CREATE TABLE model_runs (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  provider      text NOT NULL,
  model         text,
  status        text NOT NULL,
  latency_ms    integer,
  error         text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_events (
  id            bigserial PRIMARY KEY,
  workspace_id  text,
  actor         text NOT NULL,
  action        text NOT NULL,
  target_type   text,
  target_id     text,
  result        text NOT NULL,
  mode          text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_ws_time ON audit_events(workspace_id, created_at DESC);

-- Demo-only simulation flag cannot be set on a live workspace.
CREATE FUNCTION enforce_demo_outage() RETURNS trigger AS $$
BEGIN
  IF NEW.simulated_outage AND NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.id = NEW.workspace_id AND w.synthetic) THEN
    RAISE EXCEPTION 'simulated outage is only permitted in the synthetic demo workspace';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER source_configs_demo_outage BEFORE INSERT OR UPDATE ON source_configs
  FOR EACH ROW EXECUTE FUNCTION enforce_demo_outage();

-- Synthetic records may only live in synthetic workspaces and vice versa.
CREATE FUNCTION enforce_record_namespace() RETURNS trigger AS $$
DECLARE ws_synth boolean;
BEGIN
  SELECT synthetic INTO ws_synth FROM workspaces WHERE id = NEW.workspace_id;
  IF ws_synth IS DISTINCT FROM NEW.synthetic THEN
    RAISE EXCEPTION 'record namespace mismatch: synthetic=% in workspace synthetic=%', NEW.synthetic, ws_synth;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER source_records_namespace BEFORE INSERT OR UPDATE ON source_records
  FOR EACH ROW EXECUTE FUNCTION enforce_record_namespace();
