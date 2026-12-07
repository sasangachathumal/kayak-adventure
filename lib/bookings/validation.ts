import { isCountryCode } from '../countries';
import { TIME_WINDOWS, type NewBooking, type TimeWindow } from './types';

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

// ---- Dates (Asia/Colombo, UTC+5:30, no daylight saving) ----

// Same offset as TOUR_TIME_ZONE_OFFSET in transitions.ts (+05:30).
const OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** Today's date in Sri Lanka as YYYY-MM-DD. */
export function colomboToday(now: number = Date.now()): string {
  return new Date(now + OFFSET_MS).toISOString().slice(0, 10);
}

/** Adds calendar months to a YYYY-MM-DD date, clamping the day (e.g. 31 Aug + 6 → 28/29 Feb). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

/** The bookable date range: today to 6 months ahead, in Sri Lanka time. */
export function bookingDateRange(now: number = Date.now()): { min: string; max: string } {
  const min = colomboToday(now);
  return { min, max: addMonths(min, BOOKING_MONTHS_AHEAD) };
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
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

export function isValidEmail(value: string): boolean {
  return value.length <= EMAIL_MAX && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(value);
}

// Control characters other than tab / newline (notes may have line breaks).
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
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
