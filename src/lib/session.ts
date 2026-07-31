/**
 * Signed session cookies.
 *
 * The dashboard exposes real sales figures, so the gate has to hold on the
 * server: a client-side redirect would still leave /api/<mode>/<resource>
 * readable by anyone who guessed the URL. Every protected request is checked in
 * middleware against the signed cookie issued here.
 *
 * Uses Web Crypto rather than node:crypto so the same code runs in the Edge
 * middleware and in route handlers.
 */

export const SESSION_COOKIE = 'dashboard_session';
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

/**
 * Key used to sign session cookies.
 *
 * Set AUTH_SECRET in the deployment environment. Without it this falls back to
 * a constant that is committed to the repository, which means anyone who can
 * read the source can forge a session cookie and bypass the login entirely.
 * The fallback exists only so the app still boots unconfigured.
 */
const SECRET =
  process.env.AUTH_SECRET || 'insecure-development-secret-set-AUTH_SECRET';

export interface SessionPayload {
  username: string;
  role: 'admin' | 'user';
  allowedStates: string[];
  /** Unix seconds */
  exp: number;
}

const encoder = new TextEncoder();

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function signingKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/** Build a `<payload>.<signature>` token. */
export async function createSessionToken(
  payload: Omit<SessionPayload, 'exp'>,
): Promise<string> {
  const body: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  };

  const encodedBody = base64UrlEncode(encoder.encode(JSON.stringify(body)));
  const signature = await crypto.subtle.sign(
    'HMAC',
    await signingKey(),
    encoder.encode(encodedBody),
  );

  return `${encodedBody}.${base64UrlEncode(new Uint8Array(signature))}`;
}

/**
 * Verify a token's signature and expiry.
 *
 * Returns null for anything untrusted, so callers can treat null as
 * "not logged in" without distinguishing tampering from absence.
 */
export async function verifySessionToken(
  token: string | undefined,
): Promise<SessionPayload | null> {
  if (!token) return null;

  const [encodedBody, signature] = token.split('.');
  if (!encodedBody || !signature) return null;

  let valid: boolean;
  try {
    valid = await crypto.subtle.verify(
      'HMAC',
      await signingKey(),
      base64UrlDecode(signature),
      encoder.encode(encodedBody),
    );
  } catch {
    return null;
  }

  if (!valid) return null;

  try {
    const payload: SessionPayload = JSON.parse(
      new TextDecoder().decode(base64UrlDecode(encodedBody)),
    );
    if (!payload?.username || payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: SESSION_MAX_AGE_SECONDS,
};
