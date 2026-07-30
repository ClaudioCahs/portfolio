import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, signToken, verifyToken } from './lib/token';

/**
 * Establishes the session cookie.
 *
 * This has to happen in middleware rather than in a page: Next only allows
 * cookies to be written from a Route Handler, a Server Action, or here. Setting
 * it on the *request* as well as the response means the page rendering this same
 * request already sees the new session, so a first-time visitor doesn't need a
 * reload before anything works.
 */
export async function middleware(request: NextRequest) {
  const existing = await verifyToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (existing) return NextResponse.next();

  const userId = `user_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const token = await signToken(userId);

  const headers = new Headers(request.headers);
  const jar = request.cookies;
  jar.set(SESSION_COOKIE, token);
  headers.set('cookie', jar.toString());

  const response = NextResponse.next({ request: { headers } });
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}

export const config = {
  /**
   * Pages and the preview only — deliberately NOT /api.
   *
   * Middleware makes Next buffer the request body and truncate it at 10MB; a
   * truncated multipart upload then fails to parse, which is exactly what
   * produced the "upload malformed" error when five phone photos were selected
   * at once. API routes never need middleware anyway: they only ever *read* the
   * session cookie, and any client able to call them already has it from a page
   * load.
   */
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
