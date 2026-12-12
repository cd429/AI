-- SYNTHETIC DEMO SCHEMA: incident reporting module
create table incidents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  site_id uuid references sites (id),
  reported_by uuid references profiles (id),
  occurred_at timestamptz not null,
  category text not null,
  narrative text not null,
  ai_summary text,
  created_at timestamptz not null default now()
);

alter table shifts add column notes text;
alter table incidents enable row level security;
