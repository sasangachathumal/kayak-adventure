// Validation for PUT /api/admin/booking-settings (docs/booking-feature.md, E1).
// The whole object is replaced on save. Pure: safe to import from client components.

import { CURRENCIES, DEFAULT_CURRENCY, type BookingSettings, type Currency, type MessageTemplate } from './types';
import { CONTROL_CHARS, OWNER_MESSAGE_MAX, REASON_MAX, parsePriceToCents } from './validation';

export const MAX_TEMPLATES = 10;
export const TEMPLATE_TITLE_MAX = 60;

const TEMPLATE_ID = /^[A-Za-z0-9_-]{1,64}$/;

export type BookingSettingsResult =
  | { ok: true; settings: BookingSettings }
  | { ok: false; error: string };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** "" / null / undefined → null (not set); otherwise a valid amount in major units. */
function readPrice(value: unknown, label: string): { ok: true; cents: number | null } | { ok: false; error: string } {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    return { ok: true, cents: null };
  }
  const cents = parsePriceToCents(value);
  if (cents === null) return { ok: false, error: `${label} must be a valid amount, e.g. 5000 or 25.50.` };
  return { ok: true, cents };
}

function readTemplates(
  value: unknown,
  bodyMax: number,
  label: string,
): { ok: true; list: MessageTemplate[] } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true, list: [] };
  if (!Array.isArray(value)) return { ok: false, error: `Invalid ${label}.` };
  if (value.length > MAX_TEMPLATES) return { ok: false, error: `Up to ${MAX_TEMPLATES} ${label} are allowed.` };

  const list: MessageTemplate[] = [];
  const ids = new Set<string>();
  for (const [i, raw] of value.entries()) {
    if (!isRecord(raw)) return { ok: false, error: `Invalid ${label}.` };
    const title = typeof raw.title === 'string' ? raw.title.replace(CONTROL_CHARS, '').trim() : '';
    const body = typeof raw.body === 'string' ? raw.body.replace(CONTROL_CHARS, '').trim() : '';
    const n = i + 1;
    if (!title) return { ok: false, error: `${label} #${n}: please enter a title.` };
    if (title.length > TEMPLATE_TITLE_MAX) {
      return { ok: false, error: `${label} #${n}: the title is too long (max ${TEMPLATE_TITLE_MAX} characters).` };
    }
    if (!body) return { ok: false, error: `${label} #${n}: please enter the text.` };
    if (body.length > bodyMax) {
      return { ok: false, error: `${label} #${n}: the text is too long (max ${bodyMax} characters).` };
    }
    // Keep the client's id when it's valid and unique (the default template refers to it).
    let id = typeof raw.id === 'string' && TEMPLATE_ID.test(raw.id) && !ids.has(raw.id) ? raw.id : '';
    if (!id) id = crypto.randomUUID();
    ids.add(id);
    list.push({ id, title, body });
  }
  return { ok: true, list };
}

/**
 * Body: { pricing: { currency, adult, child }, messageTemplates, reasonTemplates, defaultMessageTemplateId }.
 * Prices are amounts in major units ("5000", "25.50"); empty = not set.
 */
export function parseBookingSettingsInput(body: unknown): BookingSettingsResult {
  if (!isRecord(body)) return { ok: false, error: 'Invalid booking settings.' };
  const settings: BookingSettings = {};

  if (body.pricing !== undefined && body.pricing !== null) {
    const p = body.pricing;
    if (!isRecord(p)) return { ok: false, error: 'Invalid pricing.' };
    const currency = (typeof p.currency === 'string' ? p.currency : DEFAULT_CURRENCY) as Currency;
    if (!CURRENCIES.includes(currency)) return { ok: false, error: 'Please choose a currency.' };
    const adult = readPrice(p.adult, 'Adult price');
    if (!adult.ok) return adult;
    const child = readPrice(p.child, 'Child price');
    if (!child.ok) return child;
    settings.pricing = { currency, adultCents: adult.cents, childCents: child.cents };
  }

  const messages = readTemplates(body.messageTemplates, OWNER_MESSAGE_MAX, 'Message templates');
  if (!messages.ok) return messages;
  settings.messageTemplates = messages.list;

  const reasons = readTemplates(body.reasonTemplates, REASON_MAX, 'Reason templates');
  if (!reasons.ok) return reasons;
  settings.reasonTemplates = reasons.list;

  // A default that no longer exists (e.g. its template was deleted) is simply dropped.
  const defaultId = body.defaultMessageTemplateId;
  if (typeof defaultId === 'string' && messages.list.some((t) => t.id === defaultId)) {
    settings.defaultMessageTemplateId = defaultId;
  }

  return { ok: true, settings };
}
