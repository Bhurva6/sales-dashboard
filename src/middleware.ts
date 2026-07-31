/**
 * Authentication gate.
 *
 * Everything is private by default. Only the login page, the auth endpoints and
 * static assets are reachable without a session, so neither the dashboard pages
 * nor the sales API can be read by an anonymous visitor.
 */

import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/session';

/** Reachable without a session. */
const PUBLIC_PATHS = [
  '/login',
  '/api/auth/login',
  '/api/auth/signup',
  '/api/auth/logout',
];

const isPublic = (pathname: string) =>
  PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (isPublic(pathname)) return NextResponse.next();

  const session = await verifySessionToken(
    request.cookies.get(SESSION_COOKIE)?.value,
  );

  if (!session) {
    // API callers get a status they can act on rather than a login page
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const loginUrl = new URL('/login', request.url);
    if (pathname !== '/') loginUrl.searchParams.set('next', `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  // User management is admin-only
  if (pathname.startsWith('/api/admin/') && session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  return NextResponse.next();
}

export const config = {
  /* Everything except Next internals and static files in public/ */
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
