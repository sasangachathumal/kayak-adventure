// Cross-site request check for state-changing admin requests (CSRF defence in depth on top of
// the session cookie's SameSite=Lax). Server-only. GET requests and the /admin page are not
// checked, so links from emails and other sites keep working.

import { NextResponse } from 'next/server';

/**
 * True when the browser says the request came from another site:
 * - `Origin` present: its host must be this request's host;
 * - otherwise `Sec-Fetch-Site` present: must be `same-origin` or `none` (typed / bookmarked);
 * - neither header (old browsers, scripts): allowed; the session cookie is still required.
 */
export function isCrossSite(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      return true; // e.g. "null" from sandboxed frames or privacy redirects
    }
    const ownHosts = [new URL(req.url).host, req.headers.get('host')].filter(Boolean);
    return !ownHosts.includes(originHost);
  }

  const site = req.headers.get('sec-fetch-site');
  if (site) return site !== 'same-origin' && site !== 'none';

  return false;
}

export function crossSiteForbidden(): NextResponse {
  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}
