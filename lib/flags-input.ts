import { isOwnerFlagKey, type OwnerFlagKey } from './flags';

// Validates PUT /api/admin/feature-flags: one owner switch at a time, { key, on }.

export type OwnerFlagInput = { ok: true; key: OwnerFlagKey; on: boolean } | { ok: false; error: string };

export function parseOwnerFlagInput(body: unknown): OwnerFlagInput {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Invalid request.' };
  const { key, on } = body as { key?: unknown; on?: unknown };
  if (!isOwnerFlagKey(key)) return { ok: false, error: 'Unknown feature switch.' };
  if (typeof on !== 'boolean') return { ok: false, error: 'The switch must be on or off.' };
  return { ok: true, key, on };
}
