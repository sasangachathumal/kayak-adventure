import { NextRequest, NextResponse } from 'next/server';
import { getEnv } from '@/lib/cf';
import { clientIp, isRateLimited } from '@/lib/rate-limit';
import { verifyTurnstile } from '@/lib/turnstile';
import { validateBookingRequest } from '@/lib/bookings/validation';
import { TURNSTILE_BOOKING_ACTION } from '@/lib/bookings/types';
import { generateManageToken, hashManageToken } from '@/lib/bookings/tokens';
import { createBooking } from '@/lib/bookings/repo';
import { getFeatureState, ownerFlagOn } from '@/lib/features';

// POST /api/bookings: a customer's booking request from /book (docs/booking-feature.md §6).
// Order: feature switches → rate limit → Turnstile → validation → insert. Emails come in step 5.
// Feature switches (lib/flags.ts): online booking not enabled on the site → 404; paused by the
// owner → 503.

const SAVE_FAILED =
  "We couldn't send your request just now. Please try again, or message us on WhatsApp.";

export async function POST(req: NextRequest) {
  const features = await getFeatureState();
  if (!features.platform.onlineBooking) {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }
  if (!ownerFlagOn(features, 'onlineBooking')) {
    return NextResponse.json(
      { error: 'Online booking is paused at the moment. Please message us on WhatsApp.' },
      { status: 503 },
    );
  }

  let env;
  try {
    env = await getEnv();
  } catch (err) {
    console.error('Booking request: bindings unavailable', err);
    return NextResponse.json({ error: SAVE_FAILED }, { status: 500 });
  }

  const ip = clientIp(req);

  // 1. Per-IP: 3 requests / 60 s (wrangler.jsonc). Fails open; Turnstile still applies.
  if (await isRateLimited(env.BOOKING_RATE_LIMITER, `booking:${ip}`)) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a minute and try again.' },
      { status: 429, headers: { 'Retry-After': '60' } },
    );
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  // 2. Turnstile, verified with Cloudflare (single-use token).
  const turnstileOk = await verifyTurnstile(env.TURNSTILE_SECRET_KEY, body.turnstileToken, {
    action: TURNSTILE_BOOKING_ACTION,
    hostname: req.nextUrl.hostname,
    remoteIp: ip,
  });
  if (!turnstileOk) {
    return NextResponse.json(
      { error: 'The security check failed or expired. Please try again.', fields: { turnstile: true } },
      { status: 400 },
    );
  }

  // 3. Same validation as the form.
  const result = validateBookingRequest(body);
  if (!result.ok) {
    const first = Object.values(result.errors)[0] ?? 'Please check the form.';
    return NextResponse.json({ error: first, fields: result.errors }, { status: 400 });
  }

  // 4. Save. Only the token's hash is stored; the raw token exists only in the manage link,
  //    returned here for the success screen (owner's choice, docs §6) and emailed in step 5.
  //    The link uses the request's origin, so staging and previews link to themselves.
  try {
    const token = generateManageToken();
    const booking = await createBooking(result.value, await hashManageToken(token));
    const manageUrl = `${new URL(req.url).origin}/booking/${token}`;
    return NextResponse.json(
      { ok: true, ref: booking.ref, manageUrl },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    console.error('Booking request: saving failed', err);
    return NextResponse.json({ error: SAVE_FAILED }, { status: 500 });
  }
}
