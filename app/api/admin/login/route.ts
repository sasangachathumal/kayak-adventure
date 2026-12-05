import { NextRequest, NextResponse } from 'next/server';
import { getEnv } from '@/lib/cf';
import type { CloudflareEnv } from '@/lib/types';
import { createSession, safeEqual, SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/auth';

/**
 * Per-IP login rate limit (5 attempts / 60s, configured in wrangler.jsonc).
 * Fails open: if the limiter itself errors, the attempt is allowed and logged,
 * so a limiter outage can't lock the owner out.
 */
async function isRateLimited(env: CloudflareEnv, req: NextRequest): Promise<boolean> {
  const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
  try {
    const { success } = await env.LOGIN_RATE_LIMITER.limit({ key: `login:${ip}` });
    return !success;
  } catch (err) {
    console.error('Login rate limiter failed; allowing attempt', err);
    return false;
  }
}

export async function POST(req: NextRequest) {
  try {
    const env = await getEnv();

    if (await isRateLimited(env, req)) {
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
    const isHttps = req.nextUrl.protocol === 'https:';
    res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: isHttps, sameSite: 'lax', path: '/', maxAge: SESSION_MAX_AGE });
    return res;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
