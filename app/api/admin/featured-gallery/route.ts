import { getFeaturedGalleryForWrite, saveFeaturedGallery } from '@/lib/content';
import { createGalleryHandlers } from '@/lib/gallery-handlers';

const handlers = createGalleryHandlers({
  getList: getFeaturedGalleryForWrite,
  saveList: saveFeaturedGallery,
  r2Prefix: 'featured-gallery',
  defaultAlt: 'Kayak Adventure featured preview',
});

export const POST = handlers.POST;
export const PUT = handlers.PUT;
export const DELETE = handlers.DELETE;
export const PATCH = handlers.PATCH;
