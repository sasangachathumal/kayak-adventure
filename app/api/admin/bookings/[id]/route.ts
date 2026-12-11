import { NextRequest, NextResponse } from 'next/server';
import { isAuthed } from '@/lib/auth';
import { bookingNotEnabled } from '@/lib/features';
import { deleteBooking, getBookingById, listEvents, transition } from '@/lib/bookings/repo';
import { validateOwnerAction } from '@/lib/bookings/validation';
import { crossSiteForbidden, isCrossSite } from '@/lib/same-origin';

// One booking (docs/booking-feature.md §6). Every handler checks isAuthed() first.
//   GET    → { ok, booking, events }
//   PATCH  { action, ...fields } → { ok, booking } | 400 | 404 | 409 (status changed meanwhile)
//   DELETE → { ok }
// Emails for these actions come in delivery step 5.

type Context = { params: Promise<{ id: string }> };

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
const STALE = 'This booking was already updated. It has been refreshed; check its status and try again.';
const notFound = () => NextResponse.json({ error: 'Booking not found. It may have been deleted.' }, { status: 404 });

export async function GET(_req: NextRequest, { params }: Context) {
  if (!(await isAuthed())) return unauthorized();
  if (await bookingNotEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { id } = await params;
  try {
    const booking = await getBookingById(id);
    if (!booking) return notFound();
    const events = await listEvents(id);
    return NextResponse.json({ ok: true, booking, events });
  } catch (err) {
    console.error('Admin booking read failed', err);
    return NextResponse.json({ error: 'Could not load the booking.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: Context) {
  if (!(await isAuthed())) return unauthorized();
  if (isCrossSite(req)) return crossSiteForbidden();
  if (await bookingNotEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { id } = await params;
  const body = await req.json().catch(() => null);

  try {
    const booking = await getBookingById(id);
    if (!booking) return notFound();

    // The admin sends the status it was showing. If it changed since (e.g. the customer
    // cancelled), say so instead of a confusing "action not available".
    const expected = (body as { expectedStatus?: unknown } | null)?.expectedStatus;
    if (typeof expected === 'string' && expected !== booking.status) {
      return NextResponse.json({ error: STALE }, { status: 409 });
    }

    const check = validateOwnerAction(body, booking);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

    const result = await transition(id, check.action, 'owner', check.changes, check.eventData);
    // Guarded update: another change landed between the read above and this write
    if (!result.ok) return result.reason === 'not_found' ? notFound() : NextResponse.json({ error: STALE }, { status: 409 });
    return NextResponse.json({ ok: true, booking: result.booking });
  } catch (err) {
    console.error('Admin booking action failed', err);
    return NextResponse.json({ error: 'Could not update the booking.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: Context) {
  if (!(await isAuthed())) return unauthorized();
  if (isCrossSite(req)) return crossSiteForbidden();
  if (await bookingNotEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { id } = await params;
  try {
    if (!(await deleteBooking(id))) return notFound();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Admin booking delete failed', err);
    return NextResponse.json({ error: 'Could not delete the booking.' }, { status: 500 });
  }
}
