-- Seed the existing admin account.
--
-- Before Supabase, the only account was an in-memory one created at boot from
-- ADMIN_EMAIL / ADMIN_USERNAME / ADMIN_PASSWORD, defaulting to the values
-- committed in src/lib/userStore.ts. Moving to a database dropped it, which
-- locked the dashboard. This restores the same credentials so the existing
-- admin signs in exactly as before.
--
-- The password below is a bcrypt hash of the default that is already committed
-- to this repository in plaintext. The hash is not the weak part: anyone who
-- can read the repository already knows the password, so anyone who can read
-- the repository can sign in as this admin. Change it -- see
-- docs/ACCESS_CONTROL.md -- and this row stops being a way in.
--
-- allowed_states is empty, which means unrestricted. Only admins are entitled
-- to that; the data API refuses an empty grant on a non-admin.

insert into public.users (email, username, password_hash, full_name, role, allowed_states, status)
values (
  'admin@example.com',
  'u2vp8kb',
  '$2b$10$t0q76ngDDEpA8/hn7r4kR..ywSDXvX2SexlfmcKK1lGMwhxDk2gOm',
  'Super Admin',
  'admin',
  '{}',
  'active'
)
on conflict (email) do nothing;
