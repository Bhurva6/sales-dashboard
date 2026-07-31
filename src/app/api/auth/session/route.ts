import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/session';

/**
 * Who the current session belongs to.
 *
 * The client auth store is in-memory and is lost on refresh, so the app reads
 * this on load to restore the signed-in user. Only reachable with a valid
 * session; the middleware rejects it otherwise.
 */
export async function GET(request: NextRequest) {
  const session = await verifySessionToken(
    request.cookies.get(SESSION_COOKIE)?.value,
  );

  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  return NextResponse.json({
    authenticated: true,
    username: session.username,
    role: session.role,
    allowedStates: session.allowedStates,
  });
}
