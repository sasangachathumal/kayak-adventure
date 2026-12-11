import { NextRequest, NextResponse } from 'next/server';
import { isAuthed } from '@/lib/auth';
import { getSiteSettings, getSiteSettingsForWrite, saveSiteSettings } from '@/lib/content';
import { parseSettingsInput, pickKnownSettings } from '@/lib/settings-input';
import type { SiteSettings } from '@/lib/types';
import { crossSiteForbidden, isCrossSite } from '@/lib/same-origin';

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

export async function GET() {
  if (!(await isAuthed())) return unauthorized();
  try {
    const settings = await getSiteSettings();
    return NextResponse.json({ ok: true, settings });
  } catch (err: unknown) {
    console.error('Failed to get settings', err);
    return NextResponse.json({ error: 'Failed to get settings. Please try again.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
  if (isCrossSite(req)) return crossSiteForbidden();
  try {
    const body: unknown = await req.json().catch(() => null);
    const input = parseSettingsInput(body);
    if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400 });

    const current = await getSiteSettingsForWrite();
    // Known fields only: unknown fields in the request or already stored are dropped
    const updated: SiteSettings = { ...pickKnownSettings(current), ...input.settings };

    await saveSiteSettings(updated);
    return NextResponse.json({ ok: true, settings: updated });
  } catch (err: unknown) {
    console.error('Failed to save settings', err);
    return NextResponse.json({ error: 'Failed to save settings. Please try again.' }, { status: 500 });
  }
}
