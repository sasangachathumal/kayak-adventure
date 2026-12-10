import { isCountryCode } from '../countries';
import { addMonths, colomboToday, isCalendarDate, isTime } from './dates';
import { canOwnerApply } from './transitions';
import {
  BOOKING_ACTIONS,
  CURRENCIES,
  TIME_WINDOWS,
  type Booking,
  type BookingAction,
  type BookingChanges,
  type Currency,
  type NewBooking,
  type TimeWindow,
} from './types';

// Booking request validation (docs/booking-feature.md §2 D4, D-A3, D-A4). Pure: the /book form
// runs the same checks as POST /api/bookings, so the messages match on both sides.

export const MAX_PEOPLE = 40;            // D-A3: 1–40 people in total
export const LARGE_GROUP_SIZE = 12;      // above this the form says extra guides are arranged
export const BOOKING_MONTHS_AHEAD = 6;   // D-A4
export const NAME_MAX = 100;
export const EMAIL_MAX = 254;
export const NOTES_MAX = 1000;

export const PHONE_HINT = 'Include your country code, e.g. +44 7700 900123.';

export type BookingField =
  | 'tourDate'
  | 'timeWindow'
  | 'adults'
  | 'children'
  | 'name'
  | 'email'
  | 'whatsapp'
  | 'phone'
  | 'contact'   // "at least one of WhatsApp / phone"
  | 'country'
  | 'notes';

export type FieldErrors = Partial<Record<BookingField, string>>;

export type BookingValidationResult =
  | { ok: true; value: NewBooking }
  | { ok: false; errors: FieldErrors };

/** The bookable date range: today to 6 months ahead, in Sri Lanka time. */
export function bookingDateRange(now: number = Date.now()): { min: string; max: string } {
  const min = colomboToday(now);
  return { min, max: addMonths(min, BOOKING_MONTHS_AHEAD) };
}

// ---- Fields ----

/**
 * A phone/WhatsApp number in international form: "+", country code, number (spaces, dashes,
 * dots and brackets are allowed and removed). Returns E.164 (e.g. "+447700900123"), or null.
 */
export function normalizePhone(raw: string): string | null {
  const compact = raw.replace(/[\s\-().]/g, '');
  return /^\+[1-9]\d{6,14}$/.test(compact) ? compact : null;
}

/**
 * Local part: no spaces, "@", "?", "&" or "%" (so the address can't add mailto parameters such
 * as `?bcc=` when the admin clicks it). Domain: letters, digits and hyphens in dot-separated labels.
 */
export function isValidEmail(value: string): boolean {
  return (
    value.length <= EMAIL_MAX &&
    /^[^\s@?&%]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(value)
  );
}

// Control characters other than tab / newline (notes may have line breaks).
export const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const ANY_CONTROL = /[\u0000-\u001F\u007F]/;

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function int(value: unknown): number | null {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof n === 'number' && Number.isInteger(n) ? n : null;
}

/**
 * Validates a booking request body (from the form or the API). Unknown fields are ignored.
 * On success returns the cleaned values ready for createBooking().
 */
export function validateBookingRequest(body: unknown, now: number = Date.now()): BookingValidationResult {
  const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const errors: FieldErrors = {};

  // Date
  const tourDate = str(input.tourDate);
  const range = bookingDateRange(now);
  if (!tourDate) errors.tourDate = 'Please choose a date.';
  else if (!isCalendarDate(tourDate)) errors.tourDate = 'Please choose a valid date.';
  else if (tourDate < range.min) errors.tourDate = 'Please choose today or a later date.';
  else if (tourDate > range.max) errors.tourDate = `We take bookings up to ${BOOKING_MONTHS_AHEAD} months ahead.`;

  // Time window
  const timeWindow = str(input.timeWindow) as TimeWindow;
  if (!TIME_WINDOWS.includes(timeWindow)) errors.timeWindow = 'Please choose a preferred time.';

  // People
  const adults = int(input.adults);
  const children = int(input.children ?? 0);
  if (adults === null || adults < 1) errors.adults = 'At least 1 adult is required.';
  if (children === null || children < 0) errors.children = 'Please enter a valid number of children.';
  if (adults !== null && children !== null && adults >= 1 && children >= 0 && adults + children > MAX_PEOPLE) {
    errors.adults = `For more than ${MAX_PEOPLE} people, please contact us on WhatsApp.`;
  }

  // Name
  const name = str(input.name);
  if (!name) errors.name = 'Please enter your name.';
  else if (name.length > NAME_MAX) errors.name = `Please keep your name under ${NAME_MAX} characters.`;
  else if (ANY_CONTROL.test(name)) errors.name = 'Please enter a valid name.';

  // Email
  const email = str(input.email);
  if (!email) errors.email = 'Please enter your email address.';
  else if (!isValidEmail(email)) errors.email = 'Please enter a valid email address.';

  // WhatsApp / phone: at least one, each in international form
  const whatsappRaw = str(input.whatsapp);
  const phoneRaw = str(input.phone);
  const whatsapp = whatsappRaw ? normalizePhone(whatsappRaw) : null;
  const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
  if (whatsappRaw && !whatsapp) errors.whatsapp = PHONE_HINT;
  if (phoneRaw && !phone) errors.phone = PHONE_HINT;
  if (!whatsappRaw && !phoneRaw) errors.contact = 'Please give a WhatsApp or phone number so we can reach you.';

  // Country
  const country = str(input.country);
  if (!isCountryCode(country)) errors.country = 'Please choose your country.';

  // Notes (optional)
  const notesRaw = typeof input.notes === 'string' ? input.notes.replace(CONTROL_CHARS, '').trim() : '';
  if (notesRaw.length > NOTES_MAX) errors.notes = `Please keep notes under ${NOTES_MAX} characters.`;

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      tourDate,
      timeWindow,
      adults: adults!,
      children: children!,
      name,
      email,
      whatsapp,
      phone,
      country,
      notes: notesRaw || null,
    },
  };
}

// ---- Owner actions (admin) ----

/** Tour length choices: 30 min to 6 h in 30-minute steps. */
export const DURATION_OPTIONS: readonly number[] = Array.from({ length: 12 }, (_, i) => (i + 1) * 30);
export const OWNER_MESSAGE_MAX = 1000;
export const REASON_MAX = 500;

/**
 * A price in major units ("15000", "45.50", "15,000") → minor units (cents). Up to 2 decimals.
 * Returns null if it isn't a valid non-negative amount.
 */
export function parsePriceToCents(value: unknown): number | null {
  const s = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim().replace(/,/g, '') : '';
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

export type OwnerActionResult =
  | { ok: true; action: BookingAction; changes: BookingChanges; eventData: Record<string, unknown> | null }
  | { ok: false; error: string };

function optionalText(value: unknown, max: number, label: string): { ok: true; value: string | null } | { ok: false; error: string } {
  const text = typeof value === 'string' ? value.replace(CONTROL_CHARS, '').trim() : '';
  if (text.length > max) return { ok: false, error: `Please keep the ${label} under ${max} characters.` };
  return { ok: true, value: text || null };
}

/** Start time, tour length and price: required for confirm and reschedule. */
function tourDetails(input: Record<string, unknown>):
  | { ok: true; time: string; duration: number; cents: number; currency: Currency }
  | { ok: false; error: string } {
  const time = str(input.confirmedTime);
  if (!isTime(time)) return { ok: false, error: 'Please enter a start time (HH:MM).' };
  const duration = int(input.durationMinutes);
  if (duration === null || !DURATION_OPTIONS.includes(duration)) return { ok: false, error: 'Please choose a tour length.' };
  const cents = parsePriceToCents(input.priceAmount);
  if (cents === null) return { ok: false, error: 'Please enter a valid price, e.g. 15000 or 45.50.' };
  const currency = str(input.priceCurrency) as Currency;
  if (!CURRENCIES.includes(currency)) return { ok: false, error: 'Please choose a currency.' };
  return { ok: true, time, duration, cents, currency };
}

/**
 * Validates an owner action on `booking` (PATCH /api/admin/bookings/<id>), including whether
 * it's allowed right now. Returns the column changes and the history event data.
 */
export function validateOwnerAction(
  body: unknown,
  booking: Pick<Booking, 'status' | 'tourDate' | 'confirmedTime'>,
  now: number = Date.now(),
): OwnerActionResult {
  const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const action = str(input.action) as BookingAction;
  if (!BOOKING_ACTIONS.includes(action)) return { ok: false, error: 'Unknown action.' };
  if (!canOwnerApply(action, booking, now)) {
    return { ok: false, error: 'That action isn’t available for this booking right now.' };
  }

  switch (action) {
    case 'confirm': {
      const d = tourDetails(input);
      if (!d.ok) return d;
      const msg = optionalText(input.ownerMessage, OWNER_MESSAGE_MAX, 'message');
      if (!msg.ok) return msg;
      return {
        ok: true,
        action,
        changes: {
          confirmedTime: d.time,
          durationMinutes: d.duration,
          priceAmountCents: d.cents,
          priceCurrency: d.currency,
          ownerMessage: msg.value,
        },
        eventData: { time: d.time, durationMinutes: d.duration, priceAmountCents: d.cents, priceCurrency: d.currency },
      };
    }

    case 'reschedule': {
      const tourDate = str(input.tourDate);
      const range = bookingDateRange(now);
      if (!isCalendarDate(tourDate)) return { ok: false, error: 'Please choose a valid date.' };
      if (tourDate < range.min || tourDate > range.max) {
        return { ok: false, error: `Please choose a date from today to ${BOOKING_MONTHS_AHEAD} months ahead.` };
      }
      const d = tourDetails(input);
      if (!d.ok) return d;
      const msg = optionalText(input.ownerMessage, OWNER_MESSAGE_MAX, 'message');
      if (!msg.ok) return msg;
      return {
        ok: true,
        action,
        changes: {
          tourDate,
          confirmedTime: d.time,
          durationMinutes: d.duration,
          priceAmountCents: d.cents,
          priceCurrency: d.currency,
          ownerMessage: msg.value,
          rescheduled: true,
        },
        eventData: {
          from: { date: booking.tourDate, time: booking.confirmedTime },
          to: { date: tourDate, time: d.time },
        },
      };
    }

    case 'decline':
    case 'cancel': {
      const reason = optionalText(input.reason, REASON_MAX, 'reason');
      if (!reason.ok) return reason;
      return { ok: true, action, changes: {}, eventData: reason.value ? { reason: reason.value } : null };
    }

    case 'complete':
    case 'no_show':
      return { ok: true, action, changes: {}, eventData: null };
  }
}
