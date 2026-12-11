import { NextRequest, NextResponse } from 'next/server';
import { getEnv } from '@/lib/cf';
import { createSession, safeEqual, SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/auth';
import { clientIp, isRateLimited } from '@/lib/rate-limit';
import { crossSiteForbidden, isCrossSite } from '@/lib/same-origin';

export async function POST(req: NextRequest) {
  if (isCrossSite(req)) return crossSiteForbidden();
  try {
    const env = await getEnv();

    // Per-IP: 5 attempts / 60 s (wrangler.jsonc). Fails open, so a limiter outage can't lock the owner out.
    if (await isRateLimited(env.LOGIN_RATE_LIMITER, `login:${clientIp(req)}`)) {
      return NextResponse.json(
        { error: 'Too many login attempts. Please wait a minute and try again.' },
        { status: 429, headers: { 'Retry-After': '60' } },
      );
    }

    const { password } = (await req.json().catch(() => ({ password: '' }))) as { password?: string };
    if (!password || !(await safeEqual(env.AUTH_SECRET, password, env.ADMIN_SECRET))) {
      return NextResponse.json({ error: 'Invalid Password' }, { status: 401 });
    }
    const token = await createSession(env.AUTH_SECRET);
    const res = NextResponse.json({ ok: true });
    // Always Secure, except on local dev over plain http.
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(req.nextUrl.hostname);
    res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: !local, sameSite: 'lax', path: '/', maxAge: SESSION_MAX_AGE });
    return res;
  } catch (err: unknown) {
    // Details stay in the logs; anonymous callers get a generic message.
    console.error('Admin login failed', err);
    return NextResponse.json({ error: 'Login failed. Please try again.' }, { status: 500 });
  }
}
