import { NextRequest, NextResponse } from 'next/server';
import { isAuthed } from '@/lib/auth';
import { getOwnerFlags, getOwnerFlagsForWrite, saveOwnerFlags } from '@/lib/content';
import { getPlatformFeatures } from '@/lib/features';
import { OWNER_FLAGS, resolveOwnerFlags } from '@/lib/flags';
import { parseOwnerFlagInput } from '@/lib/flags-input';
import { crossSiteForbidden, isCrossSite } from '@/lib/same-origin';

// The owner's feature switches (docs/feature-flags.md).
//   GET                    → { ok, platform, owner }
//   PUT { key, on }        → { ok, owner } | 400 | 409 (its platform feature is off)
// Platform features are Worker variables set by the developer; this route can't change them.

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

export async function GET() {
  if (!(await isAuthed())) return unauthorized();
  const [platform, owner] = await Promise.all([getPlatformFeatures(), getOwnerFlags()]);
  return NextResponse.json({ ok: true, platform, owner });
}

export async function PUT(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
  if (isCrossSite(req)) return crossSiteForbidden();
  try {
    const input = parseOwnerFlagInput(await req.json().catch(() => null));
    if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400 });

    const platform = await getPlatformFeatures();
    if (!platform[OWNER_FLAGS[input.key].feature]) {
      return NextResponse.json(
        { error: 'This feature is not available on your site. Contact your developer.' },
        { status: 409 },
      );
    }

    const stored = await getOwnerFlagsForWrite();
    stored[input.key] = { on: input.on, updatedAt: Date.now() };
    await saveOwnerFlags(stored);
    return NextResponse.json({ ok: true, owner: resolveOwnerFlags(stored) });
  } catch (err: unknown) {
    console.error('Feature flags: save failed', err);
    return NextResponse.json({ error: 'Could not save the switch. Please try again.' }, { status: 500 });
  }
}
