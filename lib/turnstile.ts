// Server-side Cloudflare Turnstile verification. The client token alone is never trusted.
// Server-only: never import this from client components.

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Verifies a Turnstile token with Cloudflare. Fails closed: a missing secret, a network
 * error or any non-success answer returns false.
 */
export async function verifyTurnstile(
  secret: string | undefined,
  token: unknown,
  remoteIp?: string,
): Promise<boolean> {
  if (!secret) {
    console.error('TURNSTILE_SECRET_KEY is not set; rejecting the request');
    return false;
  }
  if (typeof token !== 'string' || !token || token.length > 2048) return false;

  const body = new FormData();
  body.append('secret', secret);
  body.append('response', token);
  if (remoteIp && remoteIp !== 'unknown') body.append('remoteip', remoteIp);

  try {
    const res = await fetch(SITEVERIFY_URL, { method: 'POST', body });
    if (!res.ok) {
      console.error(`Turnstile siteverify returned HTTP ${res.status}`);
      return false;
    }
    const outcome = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
    if (!outcome.success) console.warn('Turnstile rejected a token', outcome['error-codes']);
    return outcome.success === true;
  } catch (err) {
    console.error('Turnstile siteverify failed', err);
    return false;
  }
}
