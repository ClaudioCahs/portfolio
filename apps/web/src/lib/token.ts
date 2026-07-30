/**
 * Session token signing, using Web Crypto so the same code runs in middleware
 * (Edge runtime) and in Node route handlers. `node:crypto` would work in only
 * one of the two.
 */

const SECRET =
  process.env.SESSION_SECRET ??
  // Local development only. A deployment without SESSION_SECRET set logs
  // everyone out on every restart, which is the loudest possible reminder.
  'dev-only-insecure-secret';

const encoder = new TextEncoder();
let keyPromise: Promise<CryptoKey> | null = null;

function getKey(): Promise<CryptoKey> {
  keyPromise ??= crypto.subtle.importKey(
    'raw',
    encoder.encode(SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
  return keyPromise;
}

function toBase64Url(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function signToken(value: string): Promise<string> {
  const signature = await crypto.subtle.sign('HMAC', await getKey(), encoder.encode(value));
  return `${value}.${toBase64Url(signature)}`;
}

export async function verifyToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;

  const separator = token.lastIndexOf('.');
  if (separator <= 0) return null;

  const value = token.slice(0, separator);
  const expected = await signToken(value);

  // Constant-time comparison: the strings are the same length by construction,
  // so a plain === would leak position through timing.
  if (expected.length !== token.length) return null;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i += 1) {
    mismatch |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  }
  return mismatch === 0 ? value : null;
}

export const SESSION_COOKIE = 'pb_session';
