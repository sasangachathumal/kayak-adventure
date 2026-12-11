// Server-side Cloudflare Turnstile verification. The client token alone is never trusted.
// Server-only: never import this from client components.

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const SITEVERIFY_TIMEOUT_MS = 10_000;
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * Verifies a Turnstile token with Cloudflare. Fails closed: a missing secret, a network
 * error or timeout, or any non-success answer returns false.
 *
 * The token must also carry the widget's `action` and come from the page's own host (the
 * request's hostname), so a token solved for another widget or site is refused. Both checks
 * are skipped on localhost, where the test keys report `example.com`.
 */
export async function verifyTurnstile(
  secret: string | undefined,
  token: unknown,
  expected: { action: string; hostname: string; remoteIp?: string },
): Promise<boolean> {
  if (!secret) {
    console.error('TURNSTILE_SECRET_KEY is not set; rejecting the request');
    return false;
  }
  if (typeof token !== 'string' || !token || token.length > 2048) return false;

  const body = new FormData();
  body.append('secret', secret);
  body.append('response', token);
  if (expected.remoteIp && expected.remoteIp !== 'unknown') body.append('remoteip', expected.remoteIp);

  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error(`Turnstile siteverify returned HTTP ${res.status}`);
      return false;
    }
    const outcome = (await res.json()) as {
      success?: boolean;
      action?: string;
      hostname?: string;
      'error-codes'?: string[];
    };
    if (outcome.success !== true) {
      console.warn('Turnstile rejected a token', outcome['error-codes']);
      return false;
    }
    if (LOCAL_HOSTS.includes(expected.hostname)) return true;
    if (outcome.action !== expected.action || outcome.hostname !== expected.hostname) {
      console.warn('Turnstile token for another action or host', {
        action: outcome.action,
        hostname: outcome.hostname,
      });
      return false;
    }
    return true;
  } catch (err) {
    console.error('Turnstile siteverify failed', err);
    return false;
  }
}
