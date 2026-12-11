import { NextRequest, NextResponse } from 'next/server';
import { isAuthed } from '@/lib/auth';
import { bookingNotEnabled } from '@/lib/features';
import { BOOKING_FILTERS, countPending, listBookings, type BookingFilter } from '@/lib/bookings/repo';
import { colomboToday } from '@/lib/bookings/dates';

// GET /api/admin/bookings?filter=pending|upcoming|past|all&q=&cursor=
// → { ok, items, nextCursor, counts: { pending } }   (docs/booking-feature.md §6)

export async function GET(req: NextRequest) {
  if (!(await isAuthed())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (await bookingNotEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const params = req.nextUrl.searchParams;
  const filterParam = params.get('filter') ?? 'pending';
  if (!BOOKING_FILTERS.includes(filterParam as BookingFilter)) {
    return NextResponse.json({ error: 'Unknown filter.' }, { status: 400 });
  }
  const cursor = Number(params.get('cursor') ?? 0);

  try {
    const [page, pending] = await Promise.all([
      listBookings({
        filter: filterParam as BookingFilter,
        today: colomboToday(),
        q: params.get('q') ?? undefined,
        cursor: Number.isInteger(cursor) && cursor >= 0 ? cursor : 0,
      }),
      countPending(),
    ]);
    return NextResponse.json({ ok: true, items: page.items, nextCursor: page.nextCursor, counts: { pending } });
  } catch (err) {
    console.error('Admin bookings list failed', err);
    return NextResponse.json({ error: 'Could not load bookings.' }, { status: 500 });
  }
}
