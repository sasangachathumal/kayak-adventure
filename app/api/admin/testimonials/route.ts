import { NextRequest, NextResponse } from 'next/server';
import { getEnv } from '@/lib/cf';
import { isAuthed } from '@/lib/auth';
import { getTestimonialsForWrite, saveTestimonials } from '@/lib/content';
import { deleteFileBestEffort } from '@/lib/r2';
import { MAX_AVATAR_BYTES, extensionFor, isAvatarType, normalizeMimeType, tooLargeMessage } from '@/lib/media-types';
import type { Testimonial, TestimonialPlatform } from '@/lib/types';
import { crossSiteForbidden, isCrossSite } from '@/lib/same-origin';

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
const unsupportedAvatar = () =>
  NextResponse.json({ error: 'Unsupported avatar type. Use a JPEG, PNG or WebP image.' }, { status: 400 });

/** An error response for an avatar that isn't allowed, or null if it's fine. */
function avatarProblem(avatar: File | null): NextResponse | null {
  if (!avatar) return null;
  if (!isAvatarType(avatar.type)) return unsupportedAvatar();
  if (avatar.size > MAX_AVATAR_BYTES) {
    return NextResponse.json({ error: tooLargeMessage('avatar', MAX_AVATAR_BYTES) }, { status: 413 });
  }
  return null;
}

// Every platform the site has an icon for (compile error here if TestimonialPlatform changes).
const PLATFORM_KEYS: Record<TestimonialPlatform, true> = {
  google: true,
  facebook: true,
  instagram: true,
  whatsapp: true,
  tripadvisor: true,
};
const isPlatform = (value: unknown): value is TestimonialPlatform =>
  typeof value === 'string' && Object.hasOwn(PLATFORM_KEYS, value);

const TEXT_LIMITS = { name: 120, location: 120, quote: 3000 } as const;

/** A 400 response if a text field is over its limit, else null. */
function textProblem(fields: { name?: string; location?: string; quote?: string }): NextResponse | null {
  for (const key of Object.keys(TEXT_LIMITS) as (keyof typeof TEXT_LIMITS)[]) {
    const value = fields[key];
    if (typeof value === 'string' && value.length > TEXT_LIMITS[key]) {
      return NextResponse.json({ error: `The ${key} is too long (max ${TEXT_LIMITS[key]} characters).` }, { status: 400 });
    }
  }
  return null;
}

const invalidPlatform = () => NextResponse.json({ error: 'Unknown review platform.' }, { status: 400 });

/** A non-empty file from the form, or null */
function avatarFrom(form: FormData): File | null {
  const avatar = form.get('avatar');
  return avatar instanceof File && avatar.size > 0 ? avatar : null;
}

/**
 * Store an avatar under a fresh random key. Keys are never built from client
 * input, and a new key per upload means a replaced avatar can't be served from
 * the year-long media cache. Callers check the type with isAvatarType first.
 */
async function uploadAvatar(bucket: R2Bucket, avatar: File): Promise<string> {
  const contentType = normalizeMimeType(avatar.type);
  const key = `avatars/${crypto.randomUUID()}.${extensionFor(contentType)}`;
  await bucket.put(key, avatar, { httpMetadata: { contentType } });
  return key;
}

// Create. The id is always generated here; any client-sent id is ignored.
export async function POST(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
  if (isCrossSite(req)) return crossSiteForbidden();
  try {
    const env = await getEnv();
    const form = await req.formData();

    const avatar = avatarFrom(form);
    const avatarError = avatarProblem(avatar);
    if (avatarError) return avatarError;

    const rawPlatform = form.get('platform') || 'google';
    if (!isPlatform(rawPlatform)) return invalidPlatform();
    const platform = rawPlatform;

    const name = (form.get('name') as string) ?? '';
    const location = (form.get('location') as string) ?? '';
    const quote = (form.get('quote') as string) ?? '';
    const textError = textProblem({ name, location, quote });
    if (textError) return textError;

    const list = await getTestimonialsForWrite();
    const avatarKey = avatar ? await uploadAvatar(env.kayak_adventure_gallery, avatar) : undefined;

    const rawRating = form.get('rating') ? parseInt(form.get('rating') as string, 10) : undefined;
    const rating = rawRating && rawRating >= 1 && rawRating <= 5 ? rawRating : 5;

    const entry: Testimonial = {
      id: crypto.randomUUID(),
      name,
      location,
      quote,
      rating,
      platform,
      avatarKey,
      createdAt: Date.now(),
    };

    await saveTestimonials([entry, ...list]);
    return NextResponse.json({ ok: true, entry });
  } catch (err: unknown) {
    console.error('Save failed', err);
    return NextResponse.json({ error: 'Save failed. Please try again.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
  if (isCrossSite(req)) return crossSiteForbidden();
  try {
    const env = await getEnv();
    const contentType = req.headers.get('content-type') || '';
    let id: string;
    let name: string | undefined;
    let location: string | undefined;
    let quote: string | undefined;
    let rating: number | undefined;
    let platform: unknown;
    let hidden: boolean | undefined;
    let avatar: File | null = null;

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      id = (form.get('id') as string) || '';
      name = (form.get('name') as string) || undefined;
      location = (form.get('location') as string) || undefined;
      quote = (form.get('quote') as string) || undefined;
      if (form.has('platform')) {
        platform = form.get('platform') || undefined;
      }
      if (form.has('hidden')) {
        hidden = form.get('hidden') === 'true';
      }
      const rawRating = form.get('rating') ? parseInt(form.get('rating') as string, 10) : undefined;
      if (rawRating && rawRating >= 1 && rawRating <= 5) rating = rawRating;

      avatar = avatarFrom(form);
      const avatarError = avatarProblem(avatar);
      if (avatarError) return avatarError;
    } else {
      const body = (await req.json().catch(() => ({}))) as {
        id?: string;
        name?: string;
        location?: string;
        quote?: string;
        rating?: number;
        platform?: unknown;
        hidden?: boolean;
      };
      id = body.id || '';
      name = body.name;
      location = body.location;
      quote = body.quote;
      platform = body.platform;
      hidden = body.hidden;
      if (body.rating && body.rating >= 1 && body.rating <= 5) rating = body.rating;
    }

    if (!id) {
      return NextResponse.json({ error: 'Missing id' }, { status: 400 });
    }
    if (platform !== undefined && !isPlatform(platform)) return invalidPlatform();
    const textError = textProblem({ name, location, quote });
    if (textError) return textError;

    const list = await getTestimonialsForWrite();
    const index = list.findIndex((t) => t.id === id);
    if (index === -1) {
      return NextResponse.json({ error: 'Testimonial not found' }, { status: 404 });
    }

    // Upload only once the testimonial is known to exist
    const avatarKey = avatar ? await uploadAvatar(env.kayak_adventure_gallery, avatar) : undefined;

    const current = list[index];
    const updated: Testimonial = {
      ...current,
      name: name !== undefined ? name : current.name,
      location: location !== undefined ? location : current.location,
      quote: quote !== undefined ? quote : current.quote,
      rating: rating !== undefined ? rating : (current.rating ?? 5),
      platform: platform !== undefined ? platform : (current.platform ?? 'google'),
      hidden: hidden !== undefined ? hidden : current.hidden,
      avatarKey: avatarKey ?? current.avatarKey,
    };

    list[index] = updated;
    await saveTestimonials(list);

    // Replaced avatar: remove the old file after the list is saved (best effort)
    if (avatarKey && current.avatarKey && current.avatarKey !== avatarKey) {
      await deleteFileBestEffort(env.kayak_adventure_gallery, current.avatarKey);
    }
    return NextResponse.json({ ok: true, entry: updated });
  } catch (err: unknown) {
    console.error('Update failed', err);
    return NextResponse.json({ error: 'Update failed. Please try again.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
  if (isCrossSite(req)) return crossSiteForbidden();
  try {
    const env = await getEnv();
    const { id } = (await req.json().catch(() => ({ id: '' }))) as { id?: string };
    if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

    const list = await getTestimonialsForWrite();
    const item = list.find((t) => t.id === id);
    // Update the list first, then remove the avatar file (best effort)
    await saveTestimonials(list.filter((t) => t.id !== id));
    if (item?.avatarKey) {
      await deleteFileBestEffort(env.kayak_adventure_gallery, item.avatarKey);
    }
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error('Delete failed', err);
    return NextResponse.json({ error: 'Delete failed. Please try again.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
  if (isCrossSite(req)) return crossSiteForbidden();
  try {
    const { orderedIds } = (await req.json().catch(() => ({}))) as { orderedIds?: string[] };
    if (!Array.isArray(orderedIds)) {
      return NextResponse.json({ error: 'orderedIds array required' }, { status: 400 });
    }

    const currentList = await getTestimonialsForWrite();
    const itemMap = new Map(currentList.map((t) => [t.id, t]));
    const reordered: Testimonial[] = [];

    for (const id of orderedIds) {
      const item = itemMap.get(id);
      if (item) {
        reordered.push(item);
        itemMap.delete(id);
      }
    }

    for (const remaining of itemMap.values()) {
      reordered.push(remaining);
    }

    await saveTestimonials(reordered);
    return NextResponse.json({ ok: true, list: reordered });
  } catch (err: unknown) {
    console.error('Reorder failed', err);
    return NextResponse.json({ error: 'Reorder failed. Please try again.' }, { status: 500 });
  }
}
