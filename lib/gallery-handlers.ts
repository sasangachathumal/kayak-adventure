import { NextRequest, NextResponse } from 'next/server';
import { getEnv } from './cf';
import { isAuthed } from './auth';
import { deleteFileBestEffort } from './r2';
import type { GalleryItem } from './types';

// Shared admin CRUD handlers for gallery-style collections stored as a list in KV
// with the files in R2. Used by /api/admin/gallery and /api/admin/featured-gallery.
// Server-only: never import this from client components.

export interface GalleryHandlerConfig {
  /** Reads the full list from KV. Must be a strict read that throws on KV errors. */
  getList: () => Promise<GalleryItem[]>;
  /** Writes the full list to KV */
  saveList: (list: GalleryItem[]) => Promise<void>;
  /** R2 key prefix for uploaded files, without a trailing slash (e.g. "gallery") */
  r2Prefix: string;
  /** Alt text used when an upload doesn't provide one */
  defaultAlt: string;
}

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

const extFor = (ct: string) =>
  ({
    'image/webp': 'webp',
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/avif': 'avif',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
  }[ct] ?? 'bin');

export function createGalleryHandlers({ getList, saveList, r2Prefix, defaultAlt }: GalleryHandlerConfig) {
  // Upload a file to R2 and prepend it to the list
  async function POST(req: NextRequest) {
    if (!(await isAuthed())) return unauthorized();
    try {
      const env = await getEnv();
      const form = await req.formData();
      const file = form.get('file') as File | null;
      if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 });

      const type = (form.get('type') as string) === 'video' ? 'video' : 'image';
      const id = crypto.randomUUID();
      const key = `${r2Prefix}/${id}.${extFor(file.type)}`;

      await env.kayak_adventure_gallery.put(key, await file.arrayBuffer(), {
        httpMetadata: { contentType: file.type },
      });

      const width = parseInt(form.get('width') as string, 10) || 800;
      const height = parseInt(form.get('height') as string, 10) || 600;

      const item: GalleryItem = {
        id,
        type,
        key,
        contentType: file.type,
        alt: (form.get('alt') as string) || defaultAlt,
        span: (form.get('span') as string) === 'tall' ? 'tall' : 'normal',
        width,
        height,
        createdAt: Date.now(),
      };

      const list = await getList();
      list.unshift(item);
      await saveList(list);
      return NextResponse.json({ ok: true, item });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Upload failed';
      return NextResponse.json({ error: message }, { status: 500 });
    }
  }

  // Update alt / span / hidden for one item
  async function PUT(req: NextRequest) {
    if (!(await isAuthed())) return unauthorized();
    try {
      const body = (await req.json().catch(() => ({}))) as {
        id?: string;
        alt?: string;
        span?: 'normal' | 'tall';
        hidden?: boolean;
      };

      if (!body.id) {
        return NextResponse.json({ error: 'Missing id' }, { status: 400 });
      }

      const list = await getList();
      const index = list.findIndex((i) => i.id === body.id);
      if (index === -1) {
        return NextResponse.json({ error: 'Item not found' }, { status: 404 });
      }

      const current = list[index];
      const updated: GalleryItem = {
        ...current,
        alt: body.alt !== undefined ? body.alt : current.alt,
        span: body.span !== undefined ? body.span : current.span,
        hidden: body.hidden !== undefined ? body.hidden : current.hidden,
      };

      list[index] = updated;
      await saveList(list);
      return NextResponse.json({ ok: true, item: updated });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Update failed';
      return NextResponse.json({ error: message }, { status: 500 });
    }
  }

  // Remove the item from the list first, then delete its R2 file. If the file
  // delete fails, an unused file is left in R2 but the site never shows a broken item.
  async function DELETE(req: NextRequest) {
    if (!(await isAuthed())) return unauthorized();
    try {
      const env = await getEnv();
      const { id } = (await req.json().catch(() => ({ id: '' }))) as { id?: string };
      if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

      const list = await getList();
      const item = list.find((i) => i.id === id);
      if (item) {
        await saveList(list.filter((i) => i.id !== id));
        await deleteFileBestEffort(env.kayak_adventure_gallery, item.key);
      }
      return NextResponse.json({ ok: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Delete failed';
      return NextResponse.json({ error: message }, { status: 500 });
    }
  }

  // Reorder by orderedIds; items not listed keep their relative order at the end
  async function PATCH(req: NextRequest) {
    if (!(await isAuthed())) return unauthorized();
    try {
      const { orderedIds } = (await req.json().catch(() => ({}))) as { orderedIds?: string[] };
      if (!Array.isArray(orderedIds)) {
        return NextResponse.json({ error: 'orderedIds array required' }, { status: 400 });
      }

      const currentList = await getList();
      const itemMap = new Map(currentList.map((item) => [item.id, item]));
      const reordered: GalleryItem[] = [];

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

      await saveList(reordered);
      return NextResponse.json({ ok: true, list: reordered });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Reorder failed';
      return NextResponse.json({ error: message }, { status: 500 });
    }
  }

  return { POST, PUT, DELETE, PATCH };
}
