import type { NextRequest } from 'next/server';

// Per-IP rate limiting with a Workers Rate Limiting binding (limits are set in wrangler.jsonc).
// Server-only: never import this from client components.

/** The client IP as Cloudflare reports it. */
export function clientIp(req: NextRequest): string {
  return req.headers.get('cf-connecting-ip') ?? 'unknown';
}

/**
 * True when `key` is over the limit. Fails open: if the limiter itself errors, the request
 * is allowed and the error logged, so a limiter outage can't lock people out.
 */
export async function isRateLimited(limiter: RateLimit, key: string): Promise<boolean> {
  try {
    const { success } = await limiter.limit({ key });
    return !success;
  } catch (err) {
    console.error(`Rate limiter failed for "${key.split(':')[0]}"; allowing request`, err);
    return false;
  }
}
