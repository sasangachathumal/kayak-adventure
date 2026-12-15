import { NextRequest, NextResponse } from 'next/server';
import { isAuthed } from '@/lib/auth';
import { bookingNotEnabled } from '@/lib/features';
import { getBookingSettingsForWrite, saveBookingSettings } from '@/lib/content';
import { parseBookingSettingsInput } from '@/lib/bookings/settings-input';
import { crossSiteForbidden, isCrossSite } from '@/lib/same-origin';

// Admin-only booking settings: suggested prices and message templates.
// PUT replaces the whole object, so no read-modify-write is needed.

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

export async function GET() {
  if (!(await isAuthed())) return unauthorized();
  if (await bookingNotEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  try {
    // Strict: a KV error is a 500, never an empty object that could be saved back
    const bookingSettings = await getBookingSettingsForWrite();
    return NextResponse.json({ ok: true, bookingSettings });
  } catch (err: unknown) {
    console.error('Booking settings: read failed', err);
    return NextResponse.json({ error: 'Could not load the booking settings. Please try again.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
  if (isCrossSite(req)) return crossSiteForbidden();
  if (await bookingNotEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  try {
    const body: unknown = await req.json().catch(() => null);
    const input = parseBookingSettingsInput(body);
    if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400 });

    await saveBookingSettings(input.settings);
    return NextResponse.json({ ok: true, bookingSettings: input.settings });
  } catch (err: unknown) {
    console.error('Booking settings: save failed', err);
    return NextResponse.json({ error: 'Could not save the booking settings. Please try again.' }, { status: 500 });
  }
}
