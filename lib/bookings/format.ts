import { TIME_WINDOW_LABELS, type Booking, type BookingStatus } from './types';

// Display formatting for bookings (form success screen, admin, and later emails). Pure.

/** "Sun, 20 Dec 2026" */
export function formatTourDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** "2 adults, 1 child" */
export function guestsLabel(adults: number, children: number): string {
  const a = `${adults} adult${adults === 1 ? '' : 's'}`;
  return children > 0 ? `${a}, ${children} child${children === 1 ? '' : 'ren'}` : a;
}

/** "1 h 30 min", "2 h", "30 min" */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** "LKR 15,000", "USD 45.50" */
export function formatPrice(amountCents: number, currency: string): string {
  const hasCents = amountCents % 100 !== 0;
  const amount = (amountCents / 100).toLocaleString('en-US', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `${currency} ${amount}`;
}

/** Major-unit string for a price input, e.g. 1500050 → "15000.5" */
export function priceInputValue(amountCents: number | null): string {
  return amountCents === null ? '' : String(amountCents / 100);
}

/** The confirmed time if set, otherwise the preferred window. */
export function whenLabel(b: Pick<Booking, 'confirmedTime' | 'timeWindow'>): string {
  return b.confirmedTime ?? TIME_WINDOW_LABELS[b.timeWindow];
}

export const STATUS_LABELS: Record<BookingStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  declined: 'Declined',
  cancelled: 'Cancelled',
  completed: 'Completed',
  no_show: 'No-show',
};

/** Digits for a wa.me link from an E.164 number. */
export function waDigits(e164: string): string {
  return e164.replace(/\D/g, '');
}
