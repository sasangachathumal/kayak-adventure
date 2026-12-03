import { NextRequest, NextResponse } from 'next/server';
import { getEnv } from '@/lib/cf';
import { isAuthed } from '@/lib/auth';
import { getTestimonialsForWrite, saveTestimonials } from '@/lib/content';
import { deleteFileBestEffort } from '@/lib/r2';
import { extensionFor, isAvatarType, normalizeMimeType } from '@/lib/media-types';
import type { Testimonial, TestimonialPlatform } from '@/lib/types';

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
const unsupportedAvatar = () =>
  NextResponse.json({ error: 'Unsupported avatar type. Use a JPEG, PNG or WebP image.' }, { status: 400 });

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
  await bucket.put(key, await avatar.arrayBuffer(), { httpMetadata: { contentType } });
  return key;
}

// Create. The id is always generated here; any client-sent id is ignored.
export async function POST(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
  try {
    const env = await getEnv();
    const form = await req.formData();

    const avatar = avatarFrom(form);
    if (avatar && !isAvatarType(avatar.type)) return unsupportedAvatar();

    const list = await getTestimonialsForWrite();
    const avatarKey = avatar ? await uploadAvatar(env.kayak_adventure_gallery, avatar) : undefined;

    const rawRating = form.get('rating') ? parseInt(form.get('rating') as string, 10) : undefined;
    const rating = rawRating && rawRating >= 1 && rawRating <= 5 ? rawRating : 5;
    const platform = (form.get('platform') as TestimonialPlatform) || 'google';

    const entry: Testimonial = {
      id: crypto.randomUUID(),
      name: (form.get('name') as string) ?? '',
      location: (form.get('location') as string) ?? '',
      quote: (form.get('quote') as string) ?? '',
      rating,
      platform,
      avatarKey,
      createdAt: Date.now(),
    };

    await saveTestimonials([entry, ...list]);
    return NextResponse.json({ ok: true, entry });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Save failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
  try {
    const env = await getEnv();
    const contentType = req.headers.get('content-type') || '';
    let id: string;
    let name: string | undefined;
    let location: string | undefined;
    let quote: string | undefined;
    let rating: number | undefined;
    let platform: TestimonialPlatform | undefined;
    let hidden: boolean | undefined;
    let avatar: File | null = null;

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      id = (form.get('id') as string) || '';
      name = (form.get('name') as string) || undefined;
      location = (form.get('location') as string) || undefined;
      quote = (form.get('quote') as string) || undefined;
      if (form.has('platform')) {
        platform = (form.get('platform') as TestimonialPlatform) || undefined;
      }
      if (form.has('hidden')) {
        hidden = form.get('hidden') === 'true';
      }
      const rawRating = form.get('rating') ? parseInt(form.get('rating') as string, 10) : undefined;
      if (rawRating && rawRating >= 1 && rawRating <= 5) rating = rawRating;

      avatar = avatarFrom(form);
      if (avatar && !isAvatarType(avatar.type)) return unsupportedAvatar();
    } else {
      const body = (await req.json().catch(() => ({}))) as {
        id?: string;
        name?: string;
        location?: string;
        quote?: string;
        rating?: number;
        platform?: TestimonialPlatform;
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
    const message = err instanceof Error ? err.message : 'Update failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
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
    const message = err instanceof Error ? err.message : 'Delete failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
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
    const message = err instanceof Error ? err.message : 'Reorder failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
