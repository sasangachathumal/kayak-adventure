import { NextRequest, NextResponse } from 'next/server';
import { getEnv } from '@/lib/cf';
import { clientIp, isRateLimited } from '@/lib/rate-limit';
import { getBookingByManageToken, transition } from '@/lib/bookings/repo';
import { canCustomerCancel, toManageView } from '@/lib/bookings/transitions';

// The customer's manage link (docs/booking-feature.md §6). The token is the only credential:
// unknown or malformed tokens get the same 404, and responses carry only the safe ManageView.
//   GET  ?token=…                      → { ok, booking }
//   POST { token, action: "cancel" }   → { ok, booking } | 403 (past cutoff) | 404 | 409 (status changed)
// Owner emails for a customer cancel come in delivery step 5.

const NO_STORE = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });

const NOT_FOUND = "We couldn't find this booking. Check the link, or message us on WhatsApp.";
const TOO_MANY = 'Too many requests. Please wait a minute and try again.';

/** Shares BOOKING_RATE_LIMITER with POST /api/bookings, under its own key. Fails open. */
async function limited(req: NextRequest): Promise<boolean> {
  try {
    const env = await getEnv();
    return await isRateLimited(env.BOOKING_RATE_LIMITER, `manage:${clientIp(req)}`);
  } catch (err) {
    console.error('Manage booking: bindings unavailable for the rate limit', err);
    return false;
  }
}

export async function GET(req: NextRequest) {
  if (await limited(req)) return json({ error: TOO_MANY }, 429, { 'Retry-After': '60' });
  try {
    const booking = await getBookingByManageToken(req.nextUrl.searchParams.get('token'));
    if (!booking) return json({ error: NOT_FOUND }, 404);
    return json({ ok: true, booking: toManageView(booking) });
  } catch (err) {
    console.error('Manage booking: read failed', err);
    return json({ error: 'Could not load your booking. Please try again.' }, 500);
  }
}

export async function POST(req: NextRequest) {
  if (await limited(req)) return json({ error: TOO_MANY }, 429, { 'Retry-After': '60' });

  const body = (await req.json().catch(() => null)) as { token?: unknown; action?: unknown } | null;
  if (!body || body.action !== 'cancel') return json({ error: 'Invalid request.' }, 400);

  try {
    const booking = await getBookingByManageToken(body.token);
    if (!booking) return json({ error: NOT_FOUND }, 404);

    if (!canCustomerCancel(booking)) {
      // Confirmed but within 24 h of the start: the owner handles it on WhatsApp.
      if (booking.status === 'confirmed') {
        return json(
          {
            error: 'Your tour starts in less than 24 hours, so it can no longer be cancelled online. Please message us on WhatsApp.',
            booking: toManageView(booking),
          },
          403,
        );
      }
      // Already declined, cancelled or finished
      return json({ error: 'This booking can no longer be cancelled.', booking: toManageView(booking) }, 409);
    }

    // Guarded on updated_at too: if the owner reschedules between this read and the update,
    // the cutoff checked above may no longer hold, so that's a 409 with the fresh booking.
    const result = await transition(booking.id, 'cancel', 'customer', {}, null, booking.updatedAt);
    if (!result.ok) {
      if (result.reason === 'not_found') return json({ error: NOT_FOUND }, 404);
      // The owner changed it between the read and the guarded update
      const fresh = await getBookingByManageToken(body.token);
      return json(
        {
          error: 'This booking was just updated. Please check its status below.',
          ...(fresh ? { booking: toManageView(fresh) } : {}),
        },
        409,
      );
    }
    return json({ ok: true, booking: toManageView(result.booking) });
  } catch (err) {
    console.error('Manage booking: cancel failed', err);
    return json({ error: "We couldn't cancel your booking just now. Please try again, or message us on WhatsApp." }, 500);
  }
}
