import { cookies } from 'next/headers';
import { ensureUser } from './store';
import { SESSION_COOKIE, verifyToken } from './token';

/**
 * Reads the session that middleware established. Nothing here writes a cookie —
 * Next only permits that from middleware, a Route Handler, or a Server Action,
 * and doing it in a page is a 500.
 *
 * Sessions are anonymous today so a student can start building before deciding
 * whether to sign up. Sign-in slots in above this: GitHub OAuth as the primary
 * route (publishing needs the token anyway) and an email magic link for the many
 * students with no GitHub account. Both end at a stable id here, so nothing
 * downstream changes when they land.
 */
export async function getUserId(): Promise<string> {
  const userId = await peekUserId();
  if (!userId) {
    // Only reachable if middleware was bypassed; better to fail loudly than to
    // silently hand the caller someone else's data.
    throw new Error('No session. Reload the page.');
  }
  ensureUser(userId);
  return userId;
}

/** Returns null rather than throwing, for routes that answer 401 themselves. */
export async function peekUserId(): Promise<string | null> {
  const jar = await cookies();
  const userId = await verifyToken(jar.get(SESSION_COOKIE)?.value);
  if (userId) ensureUser(userId);
  return userId;
}
