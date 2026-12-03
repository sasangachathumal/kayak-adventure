// Link URL check for owner-entered links (e.g. the announcement bar).
// Pure module: used by the settings API (reject on save) and by public
// components (don't render a bad link that is already stored).

const ALLOWED_SCHEMES = ['http', 'https', 'tel', 'mailto'];

/**
 * True for site paths ("/contact") and http:, https:, tel:, mailto: links.
 * Rejects javascript:, data: and other schemes, protocol-relative "//host"
 * links, backslashes (browsers treat "\" like "/") and control characters
 * (browsers strip tabs/newlines, which can hide a scheme).
 */
export function isSafeLinkUrl(url: string | null | undefined): url is string {
  if (typeof url !== 'string') return false;
  const value = url.trim();
  if (!value) return false;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return false;

  if (value.startsWith('/')) return !value.startsWith('//');

  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value)?.[1].toLowerCase();
  if (!scheme || !ALLOWED_SCHEMES.includes(scheme)) return false;

  if (scheme === 'http' || scheme === 'https') {
    try {
      return Boolean(new URL(value).hostname);
    } catch {
      return false;
    }
  }
  return value.length > scheme.length + 1; // "tel:" / "mailto:" with something after it
}
