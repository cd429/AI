-- NEXAVRYN one-time database setup for Supabase (no terminal needed).
-- How to use: Supabase dashboard -> SQL Editor -> New query -> paste this whole
-- file -> replace CHANGE_ME_TO_A_LONG_RANDOM_PASSWORD on the last line with a
-- password of 32+ random characters (letters and numbers only) -> Run.
-- Keep that password: it goes into DATABASE_URL in Vercel. Run this only once.
-- Generated from db/migrations/0001_foundation.sql; scripts/migrate.mjs will
-- treat this migration as applied.

begin;

-- NEXAVRYN foundation schema
-- Conventions
--   * All timestamps are timestamptz (stored UTC).
--   * Money is integer minor units (cents). No floating point for money.
--   * Every tenant table carries organization_id and has Row Level Security.
--   * The application connects as role nexavryn_app (no BYPASSRLS). Each request
--     runs in a transaction that sets app.user_id; policies resolve membership
--     from it. Trusted server jobs set app.system = 'on' explicitly.

create extension if not exists pgcrypto;
create extension if not exists citext;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'nexavryn_app') then
    create role nexavryn_app nologin;
  end if;
end $$;

grant usage on schema public to nexavryn_app;

-- ------------------------------------------------------------------ enums
create type org_role as enum ('owner', 'admin', 'developer', 'analyst', 'viewer');
create type severity_level as enum ('informational', 'low', 'moderate', 'high', 'critical');

create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- ------------------------------------------------------------------ identity
create table users (
  id                 uuid primary key default gen_random_uuid(),
  email              citext not null unique check (char_length(email) <= 320),
  password_hash      text not null,
  display_name       text check (char_length(display_name) <= 80),
  email_verified_at  timestamptz,
  is_platform_admin  boolean not null default false,
  suspended_at       timestamptz,
  suspended_reason   text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create trigger users_touch before update on users for each row execute function touch_updated_at();

create table sessions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users (id) on delete cascade,
  token_hash    text not null unique,      -- sha256(token); raw token only in the cookie
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  last_seen_at  timestamptz not null default now(),
  ip            text,
  user_agent    text
);
create index sessions_user_idx on sessions (user_id);
create index sessions_expires_idx on sessions (expires_at);

create table auth_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users (id) on delete cascade,
  kind        text not null check (kind in ('verify_email', 'reset_password')),
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index auth_tokens_user_idx on auth_tokens (user_id, kind);

-- ------------------------------------------------------------------ organisations
create table organizations (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 1 and 120),
  slug         text not null unique check (slug ~ '^[a-z0-9-]{2,64}$'),
  is_personal  boolean not null default false,
  created_by   uuid references users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create trigger organizations_touch before update on organizations for each row execute function touch_updated_at();

create table organization_members (
  organization_id  uuid not null references organizations (id) on delete cascade,
  user_id          uuid not null references users (id) on delete cascade,
  role             org_role not null default 'viewer',
  created_at       timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index organization_members_user_idx on organization_members (user_id);

create table organization_invitations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations (id) on delete cascade,
  email            citext not null,
  role             org_role not null check (role <> 'owner'),
  token_hash       text not null unique,
  invited_by       uuid references users (id) on delete set null,
  expires_at       timestamptz not null,
  accepted_at      timestamptz,
  revoked_at       timestamptz,
  created_at       timestamptz not null default now()
);
create index organization_invitations_org_idx on organization_invitations (organization_id);

-- ------------------------------------------------------------------ RLS helpers
create or replace function app_user_id() returns uuid language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

create or replace function app_is_system() returns boolean language sql stable as $$
  select coalesce(current_setting('app.system', true), '') = 'on'
$$;

-- security definer so policies can read memberships without recursive RLS
create or replace function app_has_org_role(p_org uuid, p_roles org_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from organization_members m
    where m.organization_id = p_org
      and m.user_id = app_user_id()
      and m.role = any (p_roles)
  )
$$;

create or replace function app_is_member(p_org uuid) returns boolean
language sql stable as $$
  select app_has_org_role(p_org, array['owner','admin','developer','analyst','viewer']::org_role[])
$$;

-- ------------------------------------------------------------------ subscriptions (org level)
create table subscriptions (
  organization_id         uuid primary key references organizations (id) on delete cascade,
  plan_id                 text not null default 'free',
  status                  text not null default 'active'
                            check (status in ('active','trialing','past_due','canceled','incomplete','incomplete_expired','unpaid','paused')),
  stripe_customer_id      text unique,
  stripe_subscription_id  text unique,
  current_period_end      timestamptz,
  cancel_at_period_end    boolean not null default false,
  last_stripe_event_at    timestamptz,             -- guards against out-of-order webhooks
  updated_at              timestamptz not null default now()
);
create trigger subscriptions_touch before update on subscriptions for each row execute function touch_updated_at();

create table stripe_events (
  id            text primary key,
  type          text not null,
  received_at   timestamptz not null default now(),
  processed_at  timestamptz,
  error         text
);

-- ------------------------------------------------------------------ applications
create table applications (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references organizations (id) on delete cascade,
  name                 text not null check (char_length(name) between 1 and 120),
  description          text not null default '' check (char_length(description) <= 2000),
  icon                 text not null default 'box' check (char_length(icon) <= 32),
  production_url       text check (production_url is null or production_url ~ '^https?://'),
  repository_url       text check (repository_url is null or repository_url ~ '^https?://'),
  primary_branch       text not null default 'main' check (char_length(primary_branch) <= 120),
  environment          text not null default 'production' check (environment in ('production','staging','development','preview')),
  owner_name           text check (char_length(owner_name) <= 120),
  deployment_provider  text check (char_length(deployment_provider) <= 80),
  database_provider    text check (char_length(database_provider) <= 80),
  context_instructions text not null default '' check (char_length(context_instructions) <= 8000),
  is_demo              boolean not null default false,
  status               text not null default 'active' check (status in ('active','archived')),
  archived_at          timestamptz,
  created_by           uuid references users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index applications_org_idx on applications (organization_id, status, updated_at desc);
create trigger applications_touch before update on applications for each row execute function touch_updated_at();

create table repository_snapshots (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references organizations (id) on delete cascade,
  application_id    uuid not null references applications (id) on delete cascade,
  sequence          int not null,
  source            text not null check (source in ('zip', 'demo')),
  label             text not null check (char_length(label) <= 160),
  commit_ref        text check (char_length(commit_ref) <= 80),
  archive_sha256    text not null,
  file_count        int not null,
  total_bytes       bigint not null,
  detector_version  text not null,
  blueprint         jsonb not null,   -- structured, redacted findings; never raw source
  created_by        uuid references users (id) on delete set null,
  created_at        timestamptz not null default now(),
  unique (application_id, sequence)
);
create index repository_snapshots_app_idx on repository_snapshots (application_id, created_at desc);

create table scan_jobs (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations (id) on delete cascade,
  application_id   uuid not null references applications (id) on delete cascade,
  snapshot_id      uuid references repository_snapshots (id) on delete set null,
  source           text not null check (source in ('zip', 'demo')),
  status           text not null default 'queued' check (status in ('queued','running','succeeded','failed')),
  error            text,
  duration_ms      int,
  created_by       uuid references users (id) on delete set null,
  created_at       timestamptz not null default now(),
  finished_at      timestamptz
);
create index scan_jobs_org_idx on scan_jobs (organization_id, created_at desc);
create index scan_jobs_app_idx on scan_jobs (application_id, created_at desc);

create table finding_reviews (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations (id) on delete cascade,
  application_id   uuid not null references applications (id) on delete cascade,
  finding_key      text not null check (char_length(finding_key) <= 200),
  status           text not null check (status in ('user_confirmed', 'rejected')),
  note             text check (char_length(note) <= 2000),
  reviewed_by      uuid references users (id) on delete set null,
  updated_at       timestamptz not null default now(),
  unique (application_id, finding_key)
);

create table service_ownership (
  id                      uuid primary key default gen_random_uuid(),
  organization_id         uuid not null references organizations (id) on delete cascade,
  application_id          uuid not null references applications (id) on delete cascade,
  service_key             text not null check (char_length(service_key) <= 100),
  account_owner           text check (char_length(account_owner) <= 200),
  responsible_person      text check (char_length(responsible_person) <= 200),
  dashboard_url           text check (dashboard_url is null or dashboard_url ~ '^https://'),
  billing_responsibility  text check (char_length(billing_responsibility) <= 200),
  renewal_date            date,
  support_contact         text check (char_length(support_contact) <= 200),
  recovery_notes          text check (char_length(recovery_notes) <= 4000),
  recovery_tested_at      date,
  updated_by              uuid references users (id) on delete set null,
  updated_at              timestamptz not null default now(),
  unique (application_id, service_key)
);

create table application_changes (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references organizations (id) on delete cascade,
  application_id      uuid not null references applications (id) on delete cascade,
  base_snapshot_id    uuid not null references repository_snapshots (id) on delete cascade,
  target_snapshot_id  uuid not null references repository_snapshots (id) on delete cascade,
  change_key          text not null,
  category            text not null,
  severity            severity_level not null,
  rule_id             text not null,
  title               text not null,
  before_value        jsonb,
  after_value         jsonb,
  evidence            jsonb not null default '[]',
  impact              text not null default '',
  review_status       text not null default 'new' check (review_status in ('new','acknowledged','reviewed')),
  note                text check (char_length(note) <= 4000),
  reviewed_by         uuid references users (id) on delete set null,
  reviewed_at         timestamptz,
  created_at          timestamptz not null default now(),
  unique (base_snapshot_id, target_snapshot_id, change_key)
);
create index application_changes_app_idx on application_changes (application_id, created_at desc);

create table risk_findings (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations (id) on delete cascade,
  application_id   uuid not null references applications (id) on delete cascade,
  snapshot_id      uuid references repository_snapshots (id) on delete set null,
  rule_id          text not null,
  risk_key         text not null,
  title            text not null,
  description      text not null,
  severity         severity_level not null,
  classification   text not null check (classification in ('confirmed_finding','potential_risk','missing_information','user_reported','verified_vulnerability')),
  evidence         jsonb not null default '[]',
  recommendation   text not null default '',
  owner            text check (char_length(owner) <= 120),
  status           text not null default 'open' check (status in ('open','accepted','dismissed','resolved')),
  status_reason    text check (char_length(status_reason) <= 2000),
  detected_at      timestamptz not null default now(),
  last_seen_at     timestamptz not null default now(),
  resolved_at      timestamptz,
  updated_at       timestamptz not null default now(),
  unique (application_id, risk_key)
);
create index risk_findings_app_idx on risk_findings (application_id, status, severity);

create table architecture_layouts (
  application_id   uuid primary key references applications (id) on delete cascade,
  organization_id  uuid not null references organizations (id) on delete cascade,
  positions        jsonb not null default '{}',
  updated_by       uuid references users (id) on delete set null,
  updated_at       timestamptz not null default now()
);

create table exports (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations (id) on delete cascade,
  application_id   uuid not null references applications (id) on delete cascade,
  snapshot_id      uuid references repository_snapshots (id) on delete set null,
  kind             text not null check (kind in ('context', 'recovery', 'changes', 'blueprint')),
  format           text not null,
  sections         text[] not null default '{}',
  created_by       uuid references users (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index exports_app_idx on exports (application_id, created_at desc);

-- ------------------------------------------------------------------ operations
create table notifications (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations (id) on delete cascade,
  user_id          uuid not null references users (id) on delete cascade,
  kind             text not null,
  title            text not null,
  body             text not null default '',
  link             text,
  dedupe_key       text not null,
  read_at          timestamptz,
  created_at       timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on notifications (user_id, created_at desc);

create table audit_logs (
  id               bigint generated always as identity primary key,
  organization_id  uuid references organizations (id) on delete cascade,
  actor_id         uuid references users (id) on delete set null,
  action           text not null,
  target_type      text,
  target_id        text,
  metadata         jsonb not null default '{}',
  ip               text,
  created_at       timestamptz not null default now()
);
create index audit_logs_org_idx on audit_logs (organization_id, created_at desc);

create table feature_flags (
  key          text primary key check (key ~ '^[a-z0-9_.]+$'),
  enabled      boolean not null default false,
  description  text not null default '',
  updated_at   timestamptz not null default now()
);

create table support_requests (
  id          uuid primary key default gen_random_uuid(),
  email       citext not null,
  name        text check (char_length(name) <= 120),
  topic       text not null default 'general' check (topic in ('general','sales','support','security','privacy')),
  message     text not null check (char_length(message) between 1 and 5000),
  status      text not null default 'open' check (status in ('open','closed')),
  created_at  timestamptz not null default now()
);

create table rate_limits (
  key           text primary key,
  window_start  timestamptz not null,
  count         int not null
);

-- ------------------------------------------------------------------ privileges
grant select, insert, update, delete on all tables in schema public to nexavryn_app;
grant usage, select on all sequences in schema public to nexavryn_app;
grant execute on all functions in schema public to nexavryn_app;

-- ------------------------------------------------------------------ row level security
-- RLS is enabled (not forced): the migration owner keeps full access, while
-- nexavryn_app, which is not the owner and has no BYPASSRLS, is always filtered.
-- Suspended users are rejected at session validation, before any query runs.
-- System-only tables: only trusted server code (app.system = 'on') may touch them.
do $$
declare t text;
begin
  foreach t in array array['users','sessions','auth_tokens','stripe_events','feature_flags',
                           'support_requests','rate_limits'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy system_all on %I for all to nexavryn_app using (app_is_system()) with check (app_is_system())', t);
  end loop;
end $$;

-- Users may read their own user row.
create policy users_self_read on users for select to nexavryn_app using (id = app_user_id());
-- Feature flags are readable by everyone.
create policy feature_flags_read on feature_flags for select to nexavryn_app using (true);

alter table organizations enable row level security;
create policy org_system on organizations for all to nexavryn_app using (app_is_system()) with check (app_is_system());
create policy org_member_read on organizations for select to nexavryn_app using (app_is_member(id));
create policy org_admin_update on organizations for update to nexavryn_app
  using (app_has_org_role(id, array['owner','admin']::org_role[]))
  with check (app_has_org_role(id, array['owner','admin']::org_role[]));

alter table organization_members enable row level security;
create policy om_system on organization_members for all to nexavryn_app using (app_is_system()) with check (app_is_system());
create policy om_member_read on organization_members for select to nexavryn_app using (app_is_member(organization_id));
create policy om_admin_write on organization_members for update to nexavryn_app
  using (app_has_org_role(organization_id, array['owner','admin']::org_role[]))
  with check (app_has_org_role(organization_id, array['owner','admin']::org_role[]));
create policy om_admin_delete on organization_members for delete to nexavryn_app
  using (app_has_org_role(organization_id, array['owner','admin']::org_role[]) or user_id = app_user_id());

alter table organization_invitations enable row level security;
create policy inv_system on organization_invitations for all to nexavryn_app using (app_is_system()) with check (app_is_system());
create policy inv_admin on organization_invitations for all to nexavryn_app
  using (app_has_org_role(organization_id, array['owner','admin']::org_role[]))
  with check (app_has_org_role(organization_id, array['owner','admin']::org_role[]));

alter table subscriptions enable row level security;
create policy sub_system on subscriptions for all to nexavryn_app using (app_is_system()) with check (app_is_system());
create policy sub_member_read on subscriptions for select to nexavryn_app using (app_is_member(organization_id));

-- Generic tenant tables:
--   read: any member; write: roles listed per table.
do $$
declare
  rec record;
begin
  for rec in
    select * from (values
      ('applications',          array['owner','admin','developer']),
      ('repository_snapshots',  array['owner','admin','developer']),
      ('scan_jobs',             array['owner','admin','developer']),
      ('finding_reviews',       array['owner','admin','developer','analyst']),
      ('service_ownership',     array['owner','admin','developer']),
      ('application_changes',   array['owner','admin','developer','analyst']),
      ('risk_findings',         array['owner','admin','developer','analyst']),
      ('architecture_layouts',  array['owner','admin','developer','analyst']),
      ('exports',               array['owner','admin','developer','analyst','viewer'])
    ) as v(tbl, roles)
  loop
    execute format('alter table %I enable row level security', rec.tbl);
    execute format('create policy tenant_system on %I for all to nexavryn_app using (app_is_system()) with check (app_is_system())', rec.tbl);
    execute format('create policy tenant_read on %I for select to nexavryn_app using (app_is_member(organization_id))', rec.tbl);
    execute format('create policy tenant_insert on %I for insert to nexavryn_app with check (app_has_org_role(organization_id, %L::org_role[]))', rec.tbl, rec.roles);
    execute format('create policy tenant_update on %I for update to nexavryn_app using (app_has_org_role(organization_id, %L::org_role[])) with check (app_has_org_role(organization_id, %L::org_role[]))', rec.tbl, rec.roles, rec.roles);
    execute format('create policy tenant_delete on %I for delete to nexavryn_app using (app_has_org_role(organization_id, array[''owner'',''admin'']::org_role[]))', rec.tbl);
  end loop;
end $$;

alter table notifications enable row level security;
create policy notif_system on notifications for all to nexavryn_app using (app_is_system()) with check (app_is_system());
create policy notif_own on notifications for select to nexavryn_app using (user_id = app_user_id());
create policy notif_own_update on notifications for update to nexavryn_app using (user_id = app_user_id()) with check (user_id = app_user_id());

alter table audit_logs enable row level security;
create policy audit_system on audit_logs for all to nexavryn_app using (app_is_system()) with check (app_is_system());
create policy audit_admin_read on audit_logs for select to nexavryn_app
  using (organization_id is not null and app_has_org_role(organization_id, array['owner','admin']::org_role[]));
-- Members may append audit entries for their own actions in orgs they belong to.
create policy audit_member_insert on audit_logs for insert to nexavryn_app
  with check (actor_id = app_user_id() and organization_id is not null and app_is_member(organization_id));

-- ------------------------------------------------------------------ seed
insert into feature_flags (key, enabled, description) values
  ('signups', true, 'Allow new account registration'),
  ('zip_import', true, 'Allow repository ZIP imports'),
  ('stripe_billing', false, 'Show paid plan checkout (requires Stripe keys)'),
  ('maintenance_mode', false, 'Block scans and imports platform-wide');


create table if not exists schema_migrations (
  name text primary key, applied_at timestamptz not null default now());
insert into schema_migrations (name) values ('0001_foundation.sql') on conflict do nothing;

-- Supabase hardening: the app never uses Supabase's public data API roles.
alter table schema_migrations enable row level security;
do $x$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon, authenticated;
    revoke all on all sequences in schema public from anon, authenticated;
    revoke execute on all functions in schema public from anon, authenticated, public;
    grant execute on all functions in schema public to nexavryn_app;
  end if;
end $x$;

commit;

alter role nexavryn_app with login password 'CHANGE_ME_TO_A_LONG_RANDOM_PASSWORD';
