import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE } from '@/lib/auth';
import { crossSiteForbidden, isCrossSite } from '@/lib/same-origin';

export async function POST(req: NextRequest) {
  if (isCrossSite(req)) return crossSiteForbidden();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return res;
}
