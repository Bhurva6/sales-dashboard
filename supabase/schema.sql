-- Dashboard accounts and access requests.
--
-- Run once against the Supabase project (SQL Editor -> New query -> Run), then
-- set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the deployment. Until those
-- are set, src/lib/userStore.ts falls back to per-instance memory and accounts
-- do not persist. See docs/ACCESS_CONTROL.md.
--
-- Only the server touches these tables, and it uses the service-role key, so
-- RLS is enabled with no policies: anon and authenticated keys get nothing,
-- the service role bypasses RLS. Do not expose the service-role key to the
-- browser.

create extension if not exists "pgcrypto";

-- Passwords are bcrypt hashes written by the application. Never store
-- plaintext here; nothing in the app reads this column back out.
create table if not exists public.users (
  id             uuid primary key default gen_random_uuid(),
  email          text        not null unique,
  username       text        not null,
  password_hash  text        not null,
  full_name      text        not null default '',
  role           text        not null default 'user' check (role in ('admin', 'user')),
  -- Upper-case state names, matching what the ERP returns ('TAMIL NADU').
  -- Empty means unrestricted, which is how admins are stored.
  allowed_states text[]      not null default '{}',
  status         text        not null default 'active' check (status in ('active', 'inactive')),
  created_at     timestamptz not null default now()
);

create unique index if not exists users_email_lower_idx
  on public.users (lower(email));

create table if not exists public.access_requests (
  id               uuid primary key default gen_random_uuid(),
  full_name        text        not null default '',
  email            text        not null unique,
  password_hash    text        not null,
  requested_states text[]      not null default '{}',
  status           text        not null default 'pending'
                   check (status in ('pending', 'approved', 'rejected')),
  requested_at     timestamptz not null default now()
);

create index if not exists access_requests_status_idx
  on public.access_requests (status, requested_at desc);

alter table public.users          enable row level security;
alter table public.access_requests enable row level security;

-- Seed the first admin. Replace the email, then set that account's password by
-- signing up through the dashboard and approving yourself, or by writing a
-- bcrypt hash here directly. The placeholder hash below matches no password.
insert into public.users (email, username, password_hash, full_name, role, allowed_states)
values (
  'admin@example.com',
  'admin',
  '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv',
  'Super Admin',
  'admin',
  '{}'
)
on conflict (email) do nothing;
