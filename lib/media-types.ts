// Allowed MIME types for uploaded media. Pure module: safe to import from client
// components (file picker `accept` lists) and server routes (validation).

export const GALLERY_IMAGE_TYPES = ['image/webp', 'image/jpeg', 'image/png', 'image/avif'] as const;
export const GALLERY_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'] as const;
export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

const EXTENSIONS: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

/** Lower-cased MIME type without parameters ("Image/JPEG; x=y" → "image/jpeg") */
export function normalizeMimeType(type: string | null | undefined): string {
  return (type ?? '').split(';')[0].trim().toLowerCase();
}

function isOneOf(list: readonly string[], type: string | null | undefined): boolean {
  return list.includes(normalizeMimeType(type));
}

export const isGalleryImageType = (type: string | null | undefined) => isOneOf(GALLERY_IMAGE_TYPES, type);
export const isGalleryVideoType = (type: string | null | undefined) => isOneOf(GALLERY_VIDEO_TYPES, type);
export const isAvatarType = (type: string | null | undefined) => isOneOf(AVATAR_TYPES, type);

/** Types /api/media will serve inline; anything else is sent as a download. */
export const isServableMediaType = (type: string | null | undefined) =>
  isGalleryImageType(type) || isGalleryVideoType(type) || isAvatarType(type);

/** File extension for an allowed type (callers validate the type first) */
export function extensionFor(type: string): string {
  return EXTENSIONS[normalizeMimeType(type)] ?? 'bin';
}
