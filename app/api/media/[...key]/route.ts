import { NextRequest } from 'next/server';
import { getEnv } from '@/lib/cf';
import { parseRange } from '@/lib/http-range';
import { isServableMediaType } from '@/lib/media-types';

// Public media server for R2 objects. Supports single byte-range requests so
// videos can seek. Keys are unique per upload, so responses are cached forever.
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ key: string[] }> },
) {
  try {
    const env = await getEnv();
    const bucket = env.kayak_adventure_gallery;
    const key = (await params).key.join('/');
    const rangeHeader = req.headers.get('range');

    if (rangeHeader) {
      // Need the object size to resolve suffix ranges and detect unsatisfiable ones
      const meta = await bucket.head(key);
      if (!meta) return new Response('Not found', { status: 404 });

      const range = parseRange(rangeHeader, meta.size);

      if (range.kind === 'unsatisfiable') {
        return new Response('Range Not Satisfiable', {
          status: 416,
          headers: { 'content-range': `bytes */${meta.size}`, 'accept-ranges': 'bytes' },
        });
      }

      if (range.kind === 'range') {
        const object = await bucket.get(key, {
          range: { offset: range.offset, length: range.length },
        });
        if (!object) return new Response('Not found', { status: 404 });

        const headers = baseHeaders(object);
        headers.set(
          'content-range',
          `bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`,
        );
        headers.set('content-length', String(range.length));
        return new Response(object.body, { status: 206, headers });
      }
      // range.kind === 'none': ignore the header and fall through to a full response
    }

    const object = await bucket.get(key);
    if (!object) return new Response('Not found', { status: 404 });

    const headers = baseHeaders(object);
    headers.set('content-length', String(object.size));
    return new Response(object.body, { status: 200, headers });
  } catch {
    return new Response('Error retrieving media', { status: 500 });
  }
}

function baseHeaders(object: R2Object) {
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  // Only allowlisted image/video types render inline. Anything else (e.g. an SVG
  // or HTML file stored before upload validation) is forced to a download so it
  // can never run as a page on this origin.
  if (!isServableMediaType(headers.get('content-type'))) {
    headers.set('content-type', 'application/octet-stream');
    headers.set('content-disposition', 'attachment');
  }
  headers.set('x-content-type-options', 'nosniff');
  headers.set('etag', object.httpEtag);
  headers.set('accept-ranges', 'bytes');
  headers.set('cache-control', 'public, max-age=31536000, immutable');
  return headers;
}
