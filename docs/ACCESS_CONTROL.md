# Access control

Who can open the dashboard, and which states they see.

## Shape of it

The ERP has one credential (`u2vp8kb`) and no per-user scoping: every call
returns the whole country. It also sends no CORS headers, so the browser cannot
call it at all. Both facts mean the Next.js server sits in the middle, and that
is where access control has to live.

```text
browser ──► Next.js middleware ──► /api/<mode>/<resource> ──► ERP
            (is there a session?)   (cut to the session's states)
```

Two separate things are being enforced:

| Layer | File | Enforces |
|---|---|---|
| Middleware | `src/middleware.ts` | Signed-in at all; `/api/admin/*` needs `role: admin` |
| Data API | `src/app/api/[mode]/[resource]/route.ts` | Rows outside the caller's states never leave the server |

The dashboard page does no access filtering. It used to, and that was the bug:
`/api/avante/sales` was reachable directly and returned everything.

## Sessions

`src/lib/session.ts` issues an HMAC-SHA256 signed cookie holding `username`,
`role`, `allowedStates` and an expiry. Web Crypto, so the same code runs in Edge
middleware and in route handlers.

**`AUTH_SECRET` must be set.** Unset, the signing key falls back to a constant
that is committed to this repository, and anyone who can read the source can mint
a cookie granting themselves admin over every state. Generate one with:

```sh
openssl rand -base64 32
```

## States

The ERP returns state names upper-cased: `GUJARAT`, `TAMIL NADU`. Grants are
stored the same way and compared through `normalizeState` in `src/lib/states.ts`,
so a grant written as `Tamil Nadu` still matches. UI labels go through
`toDisplayState`.

An empty `allowedStates` means unrestricted. That is how admins are stored, and
`/api/admin/users` refuses to create a non-admin with no states — otherwise a
misconfigured account would silently get the whole country.

## Passwords

bcrypt, cost 10, hashed at signup and at admin-create. Hashes never leave
`src/lib/userStore.ts`: callers authenticate through `verifyCredentials`, and
the `User` / `AccessRequest` types have no password field at all, so no route can
serialise one by accident. A missing account is compared against a dummy hash so
it takes as long as a wrong password.

`/api/auth/signup` is write-only. It is reachable without a session — that is the
point — so it must not be able to list applicants. That lives behind
`/api/admin/access-requests`.

## Storage

`src/lib/userStore.ts` uses Supabase when configured and a per-process array
otherwise. The fallback is for local development only: Vercel runs many
instances, so a signup handled by one is invisible to the admin list served by
another. The admin modal shows a warning when it is running unconfigured.

To make it real:

1. Create a Supabase project.
2. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in Vercel.
3. Add `SUPABASE_DB_URL` to the repository's Actions secrets and run the
   **Supabase migrations** workflow (see below).
4. Bootstrap the first admin (see below).

## Migrations

`supabase/migrations/` is applied by `.github/workflows/supabase-migrations.yml`,
which runs on push to `main` when a migration changes, and can be run by hand
from the Actions tab.

It needs one repository secret, `SUPABASE_DB_URL`. Take the **session pooler**
string from Supabase (Project Settings → Database → Connection string → Session
pooler). Two things bite here:

- The direct connection is IPv6-only and GitHub-hosted runners cannot reach it.
  That is the usual cause of a job hanging on connect.
- The CLI requires the string to be percent-encoded, so a password containing
  `@`, `#`, `/`, `?` or `:` must be escaped (`#` → `%23`, and so on).

Vercel deploys off the same push and does not wait for this job, so a migration
and the code that needs it land in parallel. For a change the new code depends
on, run the workflow manually first and merge afterwards.

Adding a migration: create `supabase/migrations/<UTC timestamp>_<name>.sql`.
They apply in filename order and each is recorded, so a file that has already
run is never re-applied — edit-in-place will not take effect, add a new file.

## The first admin

No admin is seeded. A placeholder row with an unusable hash only looks like a
working account, so bootstrapping is deliberate: sign up through `/login`, which
writes a proper bcrypt hash, then promote that request in the SQL Editor.

```sql
insert into public.users (email, username, password_hash, full_name, role, allowed_states)
select email, split_part(email, '@', 1), password_hash, full_name, 'admin', '{}'
from public.access_requests
where email = 'you@example.com';

update public.access_requests set status = 'approved' where email = 'you@example.com';
```

After that, approve everyone else from the dashboard's Access Management screen.

## Environment

| Variable | Required | Purpose |
|---|---|---|
| `AUTH_SECRET` | yes | Session cookie signing key |
| `SUPABASE_URL` | for persistence | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | for persistence | Service-role key. Server only — never expose to the browser |
| `SUPABASE_DB_URL` | for migrations | GitHub Actions secret, not a Vercel variable. Session-pooler connection string |
| `ADMIN_EMAIL` / `ADMIN_USERNAME` / `ADMIN_PASSWORD` | no | Overrides the seeded admin used by the in-memory fallback |
| `AVANTE_API_URL` / `AVANTE_API_USERNAME` / `AVANTE_API_PASSWORD` | no | ERP service account; defaults are in `src/lib/erpApi.ts` |
| `AVANTE_CACHE_TTL` | no | Seconds to cache ERP reports, default 300 |

## What the ERP team would add

Nothing here is blocked on them. The one thing only they can do is issue a
credential that physically cannot return rows outside a state list, which would
move enforcement to the source instead of relying on this layer being correct.
Worth asking for; not a prerequisite.
