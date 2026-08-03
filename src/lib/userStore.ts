/**
 * Dashboard accounts and access requests.
 *
 * These are dashboard users -- the people who log in to read reports. They are
 * unrelated to the single ERP service account the server uses to pull sales
 * data, and they live here rather than in the ERP because signup / approve /
 * grant-states has no ERP equivalent.
 *
 * Backed by Supabase when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set.
 * Without them it falls back to a per-process array, which on Vercel means each
 * serverless instance keeps its own copy: a signup handled by one instance is
 * invisible to the admin list served by another. Usable for local development,
 * not for production. See supabase/migrations/.
 *
 * Password hashes never leave this module. Callers authenticate through
 * verifyCredentials rather than reading a hash and comparing it themselves.
 */

import 'server-only';
import bcrypt from 'bcryptjs';
import supabase from './supabaseClient';
import { normalizeState } from './states';

const BCRYPT_ROUNDS = 10;

/** Public shape: no password material. */
export interface AccessRequest {
  id: string;
  fullName: string;
  email: string;
  requestedStates: string[];
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
}

/** Public shape: no password material. */
export interface User {
  id: string;
  email: string;
  username: string;
  fullName: string;
  role: 'admin' | 'user';
  allowedStates: string[];
  createdAt: string;
  status: 'active' | 'inactive';
}

type StoredUser = User & { passwordHash: string };
type StoredAccessRequest = AccessRequest & { passwordHash: string };

export const isDurable = Boolean(supabase);

let warnedAboutMemory = false;
function warnIfEphemeral() {
  if (supabase || warnedAboutMemory) return;
  warnedAboutMemory = true;
  console.warn(
    '[userStore] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set. ' +
      'Accounts and access requests are held in memory and will not survive a ' +
      'restart, and will not be shared between serverless instances.',
  );
}

export const hashPassword = (password: string) =>
  bcrypt.hash(password, BCRYPT_ROUNDS);

/**
 * A real hash of a value nobody can supply, used to burn the same time a
 * genuine comparison would when the account does not exist.
 *
 * Built on first use rather than at import, so an unauthenticated request does
 * not pay for it during a cold start.
 */
let decoyHash: Promise<string> | null = null;
const timingDecoyHash = () => (decoyHash ??= hashPassword(
  'no account matches this password',
));

const cleanStates = (states: unknown): string[] =>
  (Array.isArray(states) ? states : [])
    .map(normalizeState)
    .filter((state) => state.length > 0);

/* ------------------------------------------------------- in-memory fallback */

/**
 * Held on globalThis rather than in module scope.
 *
 * Each route handler gets its own module registry, so plain module-level arrays
 * are not shared between them: a signup handled by /api/auth/signup was
 * invisible to /api/admin/access-requests even in a single dev process. This
 * makes the fallback coherent within one process. It does nothing for
 * production, where Vercel runs many processes -- that still needs Supabase.
 */
const memory = ((globalThis as any).__dashboardUserStore ??= {
  accessRequests: [] as StoredAccessRequest[],
  users: [] as StoredUser[],
  seeded: null as Promise<void> | null,
  nextId: 1,
});

/**
 * Ids must not carry the email: they end up in logs, and this endpoint is
 * reachable without a session. A counter rather than array length, so ids stay
 * unique after a delete.
 */
const nextMemoryId = (prefix: string) => `${prefix}-${memory.nextId++}`;

const memoryAccessRequests: StoredAccessRequest[] = memory.accessRequests;
const memoryUsers: StoredUser[] = memory.users;

/**
 * Bootstrap admin, so a fresh deployment is reachable.
 *
 * Override with ADMIN_EMAIL / ADMIN_USERNAME / ADMIN_PASSWORD. The fallback
 * password is committed to this repository, so any deployment that keeps it is
 * open to anyone who reads the source.
 */
const SEED_ADMIN = {
  email: process.env.ADMIN_EMAIL || 'admin@example.com',
  username: process.env.ADMIN_USERNAME || 'u2vp8kb',
  password: process.env.ADMIN_PASSWORD || 'asdftuy#$%78@!',
};

function seedMemoryAdmin(): Promise<void> {
  if (!memory.seeded) {
    memory.seeded = hashPassword(SEED_ADMIN.password).then((passwordHash: string) => {
      memoryUsers.push({
        id: 'admin-1',
        email: SEED_ADMIN.email.toLowerCase(),
        username: SEED_ADMIN.username,
        passwordHash,
        fullName: 'Super Admin',
        role: 'admin',
        allowedStates: [],
        createdAt: new Date().toISOString(),
        status: 'active',
      });
    });
  }
  return memory.seeded;
}

/* --------------------------------------------------------------- row mapping */

const toUser = (row: any): StoredUser => ({
  id: row.id,
  email: row.email,
  username: row.username,
  passwordHash: row.password_hash ?? '',
  fullName: row.full_name,
  role: row.role === 'admin' ? 'admin' : 'user',
  allowedStates: cleanStates(row.allowed_states),
  createdAt: row.created_at,
  status: row.status === 'inactive' ? 'inactive' : 'active',
});

const toRequest = (row: any): StoredAccessRequest => ({
  id: row.id,
  fullName: row.full_name,
  email: row.email,
  passwordHash: row.password_hash ?? '',
  requestedStates: cleanStates(row.requested_states),
  status: row.status,
  requestedAt: row.requested_at,
});

/** Drop the hash before anything can serialise it into a response. */
const publicUser = ({ passwordHash, ...user }: StoredUser): User => user;
const publicRequest = ({
  passwordHash,
  ...request
}: StoredAccessRequest): AccessRequest => request;

/* -------------------------------------------------------------- access requests */

export async function getAccessRequests(): Promise<AccessRequest[]> {
  warnIfEphemeral();

  if (!supabase) {
    await seedMemoryAdmin();
    return memoryAccessRequests.map(publicRequest);
  }

  const { data, error } = await supabase
    .from('access_requests')
    .select('*')
    .order('requested_at', { ascending: false });

  if (error) throw new Error(`Reading access requests failed: ${error.message}`);

  return (data || []).map(toRequest).map(publicRequest);
}

export async function createAccessRequest(payload: {
  fullName: string;
  email: string;
  password: string;
  requestedStates: string[];
}): Promise<AccessRequest> {
  warnIfEphemeral();

  const email = payload.email.trim().toLowerCase();
  const passwordHash = await hashPassword(payload.password);
  const requestedStates = cleanStates(payload.requestedStates);

  if (!supabase) {
    await seedMemoryAdmin();
    const request: StoredAccessRequest = {
      id: nextMemoryId('req'),
      fullName: payload.fullName,
      email,
      passwordHash,
      requestedStates,
      status: 'pending',
      requestedAt: new Date().toISOString(),
    };
    memoryAccessRequests.push(request);
    return publicRequest(request);
  }

  const { data, error } = await supabase
    .from('access_requests')
    .insert([
      {
        full_name: payload.fullName,
        email,
        password_hash: passwordHash,
        requested_states: requestedStates,
      },
    ])
    .select('*')
    .single();

  if (error) throw new Error(`Creating access request failed: ${error.message}`);

  return publicRequest(toRequest(data));
}

/**
 * Approve a request and turn it into an active account.
 *
 * The password the applicant chose was hashed at signup; the hash is carried
 * across unchanged, so nothing here ever handles the plaintext.
 */
export async function approveAccessRequest(
  requestId: string,
): Promise<{ request: AccessRequest; user: User }> {
  warnIfEphemeral();

  if (!supabase) {
    await seedMemoryAdmin();
    const request = memoryAccessRequests.find((r) => r.id === requestId);
    if (!request) throw new Error('Access request not found');

    request.status = 'approved';

    // Approving twice must not create a second account -- see the upsert on the
    // Supabase path below
    const existing = memoryUsers.find((u) => u.email === request.email);
    const user: StoredUser = existing ?? {
      id: nextMemoryId('user'),
      email: request.email,
      username: request.email.split('@')[0],
      passwordHash: request.passwordHash,
      fullName: request.fullName,
      role: 'user',
      allowedStates: request.requestedStates,
      createdAt: new Date().toISOString(),
      status: 'active',
    };

    if (existing) {
      existing.passwordHash = request.passwordHash;
      existing.allowedStates = request.requestedStates;
      existing.status = 'active';
    } else {
      memoryUsers.push(user);
    }

    return { request: publicRequest(request), user: publicUser(user) };
  }

  const { data: requestRow, error: readError } = await supabase
    .from('access_requests')
    .select('*')
    .eq('id', requestId)
    .single();

  if (readError) throw new Error(`Access request not found: ${readError.message}`);

  // The insert and the status update are two round trips with no transaction
  // between them, so an approval that fails halfway leaves a user row behind
  // with the request still pending. Upserting on email makes the retry an
  // update instead of a duplicate insert or a unique-constraint failure.
  const { data: userRow, error: insertError } = await supabase
    .from('users')
    .upsert(
      [
        {
          email: requestRow.email,
          username: requestRow.email.split('@')[0],
          password_hash: requestRow.password_hash,
          full_name: requestRow.full_name,
          role: 'user',
          allowed_states: cleanStates(requestRow.requested_states),
        },
      ],
      { onConflict: 'email' },
    )
    .select('*')
    .single();

  if (insertError) throw new Error(`Creating user failed: ${insertError.message}`);

  const { error: updateError } = await supabase
    .from('access_requests')
    .update({ status: 'approved' })
    .eq('id', requestId);

  if (updateError) throw new Error(`Marking request approved failed: ${updateError.message}`);

  return {
    request: publicRequest(toRequest({ ...requestRow, status: 'approved' })),
    user: publicUser(toUser(userRow)),
  };
}

export async function rejectAccessRequest(requestId: string): Promise<AccessRequest> {
  warnIfEphemeral();

  if (!supabase) {
    await seedMemoryAdmin();
    const request = memoryAccessRequests.find((r) => r.id === requestId);
    if (!request) throw new Error('Access request not found');
    request.status = 'rejected';
    return publicRequest(request);
  }

  const { data, error } = await supabase
    .from('access_requests')
    .update({ status: 'rejected' })
    .eq('id', requestId)
    .select('*')
    .single();

  if (error) throw new Error(`Rejecting access request failed: ${error.message}`);

  return publicRequest(toRequest(data));
}

/* ----------------------------------------------------------------------- users */

async function loadUsers(): Promise<StoredUser[]> {
  warnIfEphemeral();

  if (!supabase) {
    await seedMemoryAdmin();
    return memoryUsers;
  }

  const { data, error } = await supabase
    .from('users')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw new Error(`Reading users failed: ${error.message}`);

  return (data || []).map(toUser);
}

export async function getUsers(): Promise<User[]> {
  return (await loadUsers()).map(publicUser);
}

/**
 * Check a login. Returns null for both "no such account" and "wrong password"
 * so callers cannot use the distinction to enumerate valid emails.
 */
export async function verifyCredentials(
  identifier: string,
  password: string,
): Promise<User | null> {
  const needle = identifier.trim().toLowerCase();
  const users = await loadUsers();

  const user = users.find(
    (candidate) =>
      candidate.email.toLowerCase() === needle ||
      candidate.username.toLowerCase() === needle,
  );

  // Compare against a real hash when the account is missing, so a bad email
  // costs the same as a bad password. It has to be a genuine bcrypt hash:
  // bcryptjs length-checks the digest and returns false immediately for
  // anything that is not 60 characters, which would make a missing account
  // return in microseconds while a real one takes ~100ms.
  const hash = user?.passwordHash || (await timingDecoyHash());
  const matches = await bcrypt.compare(password, hash).catch(() => false);

  if (!user || !matches) return null;
  return publicUser(user);
}

export async function createUser(payload: {
  email: string;
  password: string;
  states: string[];
  role?: string;
  fullName?: string;
}): Promise<User> {
  warnIfEphemeral();

  const email = payload.email.trim().toLowerCase();
  const passwordHash = await hashPassword(payload.password);
  const role = payload.role === 'admin' ? 'admin' : 'user';
  const allowedStates = cleanStates(payload.states);
  const fullName = payload.fullName || email.split('@')[0];

  if (!supabase) {
    await seedMemoryAdmin();
    const user: StoredUser = {
      id: nextMemoryId('user'),
      email,
      username: email.split('@')[0],
      passwordHash,
      fullName,
      role,
      allowedStates,
      createdAt: new Date().toISOString(),
      status: 'active',
    };
    memoryUsers.push(user);
    return publicUser(user);
  }

  const { data, error } = await supabase
    .from('users')
    .insert([
      {
        email,
        username: email.split('@')[0],
        password_hash: passwordHash,
        full_name: fullName,
        role,
        allowed_states: allowedStates,
      },
    ])
    .select('*')
    .single();

  if (error) throw new Error(`Creating user failed: ${error.message}`);

  return publicUser(toUser(data));
}

export async function deleteUser(userId: string): Promise<void> {
  warnIfEphemeral();

  if (!supabase) {
    await seedMemoryAdmin();
    const index = memoryUsers.findIndex((user) => user.id === userId);
    if (index === -1) throw new Error('User not found');
    memoryUsers.splice(index, 1);
    return;
  }

  const { error } = await supabase.from('users').delete().eq('id', userId);
  if (error) throw new Error(`Deleting user failed: ${error.message}`);
}
