import { b64url } from '../encoding';

// Customer manage-link tokens (docs/booking-feature.md §9). The raw token only ever exists in
// the customer's link; D1 stores its SHA-256 hash and lookups go by hash.

/** A new random manage token: 32 bytes, base64url. */
export function generateManageToken(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** Whether `value` has the shape of a manage token (43 base64url characters), checked before any lookup. */
export function isManageTokenFormat(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
}

/** SHA-256 of the token, base64url. This is what D1 stores (`manage_token_hash`). */
export async function hashManageToken(token: string): Promise<string> {
  return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
}
