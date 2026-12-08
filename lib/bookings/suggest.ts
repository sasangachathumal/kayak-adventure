// Helpers for the admin action form (docs/booking-feature.md E-D1, E-D2): the suggested
// price and message-template placeholders. Pure: safe to import from client components.

import type { BookingSettings, Currency } from './types';
import { formatTourDate, guestsLabel } from './format';

/** Placeholders a template may use; filled in when the owner picks the template. */
export const TEMPLATE_PLACEHOLDERS = [
  { key: '{name}', label: "Customer's first name" },
  { key: '{date}', label: 'Tour date, e.g. Fri, 12 Dec 2026' },
  { key: '{time}', label: 'Start time you enter' },
  { key: '{guests}', label: 'e.g. 2 adults, 1 child' },
  { key: '{ref}', label: 'Booking reference' },
] as const;

export type PriceSuggestion = { cents: number; currency: Currency; breakdown: string };

function amount(cents: number): string {
  return (cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

/**
 * adults × adult price + children × child price, e.g.
 * "2 adults × 5,000 + 1 child × 2,500 = LKR 12,500".
 * null when a needed price isn't set (e.g. children booked but no child price).
 */
export function suggestPrice(
  pricing: BookingSettings['pricing'],
  adults: number,
  children: number,
): PriceSuggestion | null {
  if (!pricing) return null;
  const { adultCents, childCents, currency } = pricing;
  if (adults > 0 && adultCents === null) return null;
  if (children > 0 && childCents === null) return null;

  const parts: string[] = [];
  let cents = 0;
  if (adults > 0 && adultCents !== null) {
    cents += adults * adultCents;
    parts.push(`${adults} adult${adults === 1 ? '' : 's'} × ${amount(adultCents)}`);
  }
  if (children > 0 && childCents !== null) {
    cents += children * childCents;
    parts.push(`${children} child${children === 1 ? '' : 'ren'} × ${amount(childCents)}`);
  }
  if (parts.length === 0) return null;
  return { cents, currency, breakdown: `${parts.join(' + ')} = ${currency} ${amount(cents)}` };
}

export type TemplateValues = {
  name: string;
  tourDate: string;      // YYYY-MM-DD
  time: string;          // HH:MM, may be empty
  adults: number;
  children: number;
  ref: string;
};

/**
 * Fills the placeholders. An empty value (e.g. no start time yet) leaves its placeholder
 * in place, so the owner can see what's still missing.
 */
export function fillTemplate(body: string, v: TemplateValues): string {
  const values: Record<string, string> = {
    name: v.name.trim().split(/\s+/)[0] ?? '',
    date: v.tourDate ? formatTourDate(v.tourDate) : '',
    time: v.time,
    guests: guestsLabel(v.adults, v.children),
    ref: v.ref,
  };
  return body.replace(/\{(name|date|time|guests|ref)\}/g, (match, key: string) => values[key] || match);
}
