import { colomboToday, tourStartMs } from './dates';
import type { Booking, BookingAction, BookingEventType, BookingStatus, ManageView } from './types';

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

/** Whether `action` may start from `status` (the rule the repo's UPDATE is guarded with). */
export function canApply(action: BookingAction, status: BookingStatus): boolean {
  return TRANSITIONS[action].from.includes(status);
}

/** Completed / No-show can only be recorded from the tour date on (Sri Lanka time). */
export const DAY_OF_ACTIONS: readonly BookingAction[] = ['complete', 'no_show'];

export function isTourDayOrLater(tourDate: string, now: number = Date.now()): boolean {
  return colomboToday(now) >= tourDate;
}

/**
 * Whether the owner can run `action` on this booking now: the status rule, plus the
 * tour-date rule for Completed / No-show.
 */
export function canOwnerApply(
  action: BookingAction,
  booking: Pick<Booking, 'status' | 'tourDate'>,
  now: number = Date.now(),
): boolean {
  if (!canApply(action, booking.status)) return false;
  if (DAY_OF_ACTIONS.includes(action)) return isTourDayOrLater(booking.tourDate, now);
  return true;
}

/** The owner actions available for a booking right now, in display order. */
export function availableActions(
  booking: Pick<Booking, 'status' | 'tourDate'>,
  now: number = Date.now(),
): BookingAction[] {
  return (Object.keys(TRANSITIONS) as BookingAction[]).filter((action) => canOwnerApply(action, booking, now));
}

/** Customers can cancel a confirmed booking until this long before the start (D-A5). */
export const CUSTOMER_CANCEL_CUTOFF_MS = 24 * 60 * 60 * 1000;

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

/** The safe subset of a booking shown on the customer's manage page (no contact details). */
export function toManageView(
  booking: Booking,
  { cancelOff = false, now = Date.now() }: { cancelOff?: boolean; now?: number } = {},
): ManageView {
  return {
    ref: booking.ref,
    status: booking.status,
    tourDate: booking.tourDate,
    timeWindow: booking.timeWindow,
    adults: booking.adults,
    children: booking.children,
    confirmedTime: booking.confirmedTime,
    durationMinutes: booking.durationMinutes,
    priceAmountCents: booking.priceAmountCents,
    priceCurrency: booking.priceCurrency,
    ownerMessage: booking.ownerMessage,
    rescheduled: booking.rescheduled,
    canCancel: !cancelOff && canCustomerCancel(booking, now),
    cancelOff,
  };
}
