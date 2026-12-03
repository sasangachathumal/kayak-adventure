import { isSafeLinkUrl } from './safe-url';
import type { AnnouncementBar, SiteSettings } from './types';

// Validation for PUT /api/admin/settings. Only known fields are accepted;
// values are stored exactly as sent (no trimming), so the admin form stays in
// sync with what was saved.

export const MAX_SETTING_LENGTH = 500;

const CONTACT_FIELDS = {
  whatsappNumber: 'WhatsApp number',
  phoneNumber: 'Phone number',
  email: 'Email',
  operatingHours: 'Operating hours',
  tourPricingNotice: 'Tour pricing notice',
} as const;

type ContactField = keyof typeof CONTACT_FIELDS;

export type SettingsInputResult =
  | { ok: true; settings: Partial<SiteSettings> }
  | { ok: false; error: string };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** undefined = not sent; string = valid; { error } = invalid */
function readText(source: Record<string, unknown>, field: string, label: string): string | undefined | { error: string } {
  const value = source[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') return { error: `${label} must be text.` };
  if (value.length > MAX_SETTING_LENGTH) {
    return { error: `${label} is too long (max ${MAX_SETTING_LENGTH} characters).` };
  }
  return value;
}

/** Parse a settings update. Fields that aren't sent are left out (keep current). */
export function parseSettingsInput(body: unknown): SettingsInputResult {
  if (!isRecord(body)) return { ok: false, error: 'Invalid settings.' };
  const settings: Partial<SiteSettings> = {};

  for (const [field, label] of Object.entries(CONTACT_FIELDS) as [ContactField, string][]) {
    const value = readText(body, field, label);
    if (typeof value === 'object') return { ok: false, error: value.error };
    if (value !== undefined) settings[field] = value;
  }

  if (body.announcement !== undefined && body.announcement !== null) {
    const a = body.announcement;
    if (!isRecord(a)) return { ok: false, error: 'Invalid announcement.' };

    const text = readText(a, 'text', 'Banner text');
    const linkText = readText(a, 'linkText', 'Link text');
    const linkUrl = readText(a, 'linkUrl', 'Link URL');
    for (const v of [text, linkText, linkUrl]) {
      if (typeof v === 'object') return { ok: false, error: v.error };
    }

    if (typeof linkUrl === 'string' && linkUrl.trim() !== '' && !isSafeLinkUrl(linkUrl)) {
      return {
        ok: false,
        error: 'Link URL must be a site path (e.g. /contact) or start with https://, http://, tel: or mailto:.',
      };
    }

    const announcement: AnnouncementBar = {
      enabled: a.enabled === true,
      text: (text as string | undefined) ?? '',
      linkText: linkText as string | undefined,
      linkUrl: linkUrl as string | undefined,
    };
    settings.announcement = announcement;
  }

  return { ok: true, settings };
}

/** Copy only known fields, dropping anything else that may already be stored. */
export function pickKnownSettings(s: SiteSettings): SiteSettings {
  const out: SiteSettings = {};
  for (const field of Object.keys(CONTACT_FIELDS) as ContactField[]) {
    if (s[field] !== undefined) out[field] = s[field];
  }
  if (s.announcement) {
    out.announcement = {
      enabled: s.announcement.enabled,
      text: s.announcement.text,
      linkText: s.announcement.linkText,
      linkUrl: s.announcement.linkUrl,
    };
  }
  return out;
}
