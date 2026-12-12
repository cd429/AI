-- SYNTHETIC DEMO SCHEMA
create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  stripe_customer_id text,
  created_at timestamptz not null default now()
);

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  organization_id uuid references organizations (id),
  full_name text not null,
  role text not null default 'guard',
  created_at timestamptz not null default now()
);

create table sites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name text not null,
  address text
);

create table shifts (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references sites (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled'
);

create table shift_assignments (
  shift_id uuid not null references shifts (id) on delete cascade,
  profile_id uuid not null references profiles (id),
  primary key (shift_id, profile_id)
);

alter table organizations enable row level security;
alter table shifts enable row level security;
