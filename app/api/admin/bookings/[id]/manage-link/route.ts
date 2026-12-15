import { NextRequest, NextResponse } from 'next/server';
import { isAuthed } from '@/lib/auth';
import { bookingNotEnabled } from '@/lib/features';
import { replaceManageToken } from '@/lib/bookings/repo';
import { generateManageToken, hashManageToken } from '@/lib/bookings/tokens';
import { crossSiteForbidden, isCrossSite } from '@/lib/same-origin';

// POST /api/admin/bookings/<id>/manage-link → { ok, manageUrl } | 404 | 409 (not pending/confirmed)
// A new customer link for the owner to send (docs/booking-feature.md §6). Only the token's hash
// is stored, so the old link can't be shown again: this replaces it, and the old one stops working.

type Context = { params: Promise<{ id: string }> };

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: NextRequest, { params }: Context) {
  if (!(await isAuthed())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (isCrossSite(req)) return crossSiteForbidden();
  if (await bookingNotEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { id } = await params;

  try {
    const token = generateManageToken();
    const result = await replaceManageToken(id, await hashManageToken(token));
    if (!result.ok) {
      return result.reason === 'not_found'
        ? NextResponse.json({ error: 'Booking not found. It may have been deleted.' }, { status: 404 })
        : NextResponse.json(
            { error: 'Only pending or confirmed bookings get a customer link.' },
            { status: 409 },
          );
    }
    // Same as the /book success screen: the link uses the request's origin, so staging and
    // previews link to themselves.
    const manageUrl = `${new URL(req.url).origin}/booking/${token}`;
    return NextResponse.json({ ok: true, manageUrl }, { headers: NO_STORE });
  } catch (err) {
    console.error('Admin manage link failed', err);
    return NextResponse.json({ error: 'Could not create the link. Please try again.' }, { status: 500 });
  }
}
