import type { Booking, BookingAction, BookingEventType, BookingStatus } from './types';

// The booking status machine (docs/booking-feature.md §4). Pure: used by the API routes,
// the repo's guarded updates and the admin UI, so every side agrees on what's allowed.

type Transition = {
  /** Statuses the action may start from. The repo's UPDATE is guarded with exactly these. */
  from: readonly BookingStatus[];
  to: BookingStatus;
  /** History event recorded with the change */
  event: BookingEventType;
};

export const TRANSITIONS: Record<BookingAction, Transition> = {
  confirm: { from: ['pending'], to: 'confirmed', event: 'confirmed' },
  decline: { from: ['pending'], to: 'declined', event: 'declined' },
  reschedule: { from: ['confirmed'], to: 'confirmed', event: 'rescheduled' },
  cancel: { from: ['pending', 'confirmed'], to: 'cancelled', event: 'cancelled' },
  complete: { from: ['confirmed'], to: 'completed', event: 'completed' },
  no_show: { from: ['confirmed'], to: 'no_show', event: 'no_show' },
};

/** Whether the owner can run `action` on a booking in `status`. */
export function canApply(action: BookingAction, status: BookingStatus): boolean {
  return TRANSITIONS[action].from.includes(status);
}

/** The owner actions available for a booking in `status`, in display order. */
export function allowedActions(status: BookingStatus): BookingAction[] {
  return (Object.keys(TRANSITIONS) as BookingAction[]).filter((action) => canApply(action, status));
}

/** Sri Lanka is UTC+5:30 all year (no daylight saving). */
export const TOUR_TIME_ZONE_OFFSET = '+05:30';

/** Customers can cancel a confirmed booking until this long before the start (D-A5). */
export const CUSTOMER_CANCEL_CUTOFF_MS = 24 * 60 * 60 * 1000;

/**
 * The tour start as ms since epoch, from a YYYY-MM-DD date and an optional HH:MM time
 * in Sri Lanka time. Without a time it uses 00:00, which gives the earliest (strictest) cutoff.
 * Returns NaN for malformed input.
 */
export function tourStartMs(tourDate: string, confirmedTime: string | null): number {
  const time = confirmedTime ?? '00:00';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tourDate) || !/^\d{2}:\d{2}$/.test(time)) return NaN;
  return Date.parse(`${tourDate}T${time}:00${TOUR_TIME_ZONE_OFFSET}`);
}

/**
 * Whether the customer may cancel from the manage link: always while pending; while
 * confirmed, only until 24 h before the confirmed start. Never from a final status.
 */
export function canCustomerCancel(
  booking: Pick<Booking, 'status' | 'tourDate' | 'confirmedTime'>,
  now: number = Date.now(),
): boolean {
  if (booking.status === 'pending') return true;
  if (booking.status !== 'confirmed') return false;
  const start = tourStartMs(booking.tourDate, booking.confirmedTime);
  return Number.isFinite(start) && now <= start - CUSTOMER_CANCEL_CUTOFF_MS;
}
