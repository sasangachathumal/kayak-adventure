// Parses an HTTP Range header (RFC 9110 §14) for a single byte range.
//
// Supported forms:
//   bytes=500-999   bytes 500 to 999 inclusive (end is clamped to the last byte)
//   bytes=500-      byte 500 to the end
//   bytes=-500      the last 500 bytes
//
// Anything else (no header, other units, multiple ranges, malformed syntax) is
// ignored: the caller should send the full file with 200, as the RFC allows.

export type ByteRange =
  | { kind: 'none' }                              // ignore the header; send the full file
  | { kind: 'unsatisfiable' }                     // respond 416 with `Content-Range: bytes */<size>`
  | { kind: 'range'; offset: number; length: number };

const SINGLE_RANGE = /^bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i;

export function parseRange(header: string | null | undefined, size: number): ByteRange {
  if (!header) return { kind: 'none' };

  const m = SINGLE_RANGE.exec(header.trim());
  if (!m) return { kind: 'none' };

  const [, startStr, endStr] = m;

  // "bytes=-" has neither part: invalid syntax
  if (startStr === '' && endStr === '') return { kind: 'none' };

  // Suffix range: the last N bytes
  if (startStr === '') {
    const suffix = Number(endStr);
    if (suffix === 0 || size === 0) return { kind: 'unsatisfiable' };
    const length = Math.min(suffix, size);
    return { kind: 'range', offset: size - length, length };
  }

  const start = Number(startStr);
  if (start >= size) return { kind: 'unsatisfiable' };

  if (endStr === '') {
    return { kind: 'range', offset: start, length: size - start };
  }

  const end = Number(endStr);
  if (end < start) return { kind: 'none' }; // invalid range: ignore it

  const lastByte = Math.min(end, size - 1);
  return { kind: 'range', offset: start, length: lastByte - start + 1 };
}
