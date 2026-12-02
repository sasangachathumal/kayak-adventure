import { getGalleryForWrite, saveGallery } from '@/lib/content';
import { createGalleryHandlers } from '@/lib/gallery-handlers';

const handlers = createGalleryHandlers({
  getList: getGalleryForWrite,
  saveList: saveGallery,
  r2Prefix: 'gallery',
  defaultAlt: 'Kayak Adventure gallery moment',
});

export const POST = handlers.POST;
export const PUT = handlers.PUT;
export const DELETE = handlers.DELETE;
export const PATCH = handlers.PATCH;
