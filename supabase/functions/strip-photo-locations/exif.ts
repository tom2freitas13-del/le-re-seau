// The position a camera writes into a photo: the GPS block of its EXIF, and
// sometimes a copy as text (XMP). Both are blanked in place: the file keeps its
// size and layout (any container: JPEG, HEIC, WebP), its picture and its
// orientation. Plain Uint8Array code: runs in Deno and in the tests.

const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0, 0]; // "Exif\0\0"
const XMP_START = [...'<x:xmpmeta'].map(c => c.charCodeAt(0));
const XMP_END = [...'</x:xmpmeta>'].map(c => c.charCodeAt(0));
const GPS_TEXT = [...'GPS'].map(c => c.charCodeAt(0));
// EXIF sits at the start of a file.
const SEARCH_LIMIT = 1 << 20;
const GPS_POINTER = 0x8825;
// Bytes per value, by EXIF type.
const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

function find(bytes: Uint8Array, pattern: number[], from = 0, to = bytes.length): number {
  outer: for (let i = from; i <= Math.min(to, bytes.length) - pattern.length; i++) {
    for (let j = 0; j < pattern.length; j++) if (bytes[i + j] !== pattern[j]) continue outer;
    return i;
  }
  return -1;
}

interface GpsBlock { at: number; entries: number; values: Array<[start: number, size: number]> }

function gpsBlock(bytes: Uint8Array): GpsBlock | null {
  const header = find(bytes, EXIF_HEADER, 0, SEARCH_LIMIT);
  if (header < 0) return null;
  const tiff = header + EXIF_HEADER.length;
  const inFile = (offset: number, size: number) => offset >= 0 && offset + size <= bytes.length;
  if (!inFile(tiff, 8)) return null;
  const le = bytes[tiff] === 0x49 && bytes[tiff + 1] === 0x49;
  if (!le && !(bytes[tiff] === 0x4d && bytes[tiff + 1] === 0x4d)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (o: number) => view.getUint16(o, le);
  const u32 = (o: number) => view.getUint32(o, le);

  const ifd0 = tiff + u32(tiff + 4);
  if (!inFile(ifd0, 2)) return null;
  for (let i = 0, n = u16(ifd0); i < n; i++) {
    const entry = ifd0 + 2 + i * 12;
    if (!inFile(entry, 12)) return null;
    if (u16(entry) !== GPS_POINTER) continue;
    const at = tiff + u32(entry + 8);
    if (!inFile(at, 2)) return null;
    const entries = u16(at);
    if (!inFile(at, 2 + entries * 12 + 4)) return null;
    const values: GpsBlock['values'] = [];
    for (let j = 0; j < entries; j++) {
      const e = at + 2 + j * 12;
      const size = (TYPE_SIZE[u16(e + 2)] ?? 1) * u32(e + 4);
      // Up to 4 bytes, the value is inside the entry itself.
      if (size > 4 && inFile(tiff + u32(e + 8), size)) values.push([tiff + u32(e + 8), size]);
    }
    return { at, entries, values };
  }
  return null;
}

/** [start, end) of an XMP packet holding a position. */
function xmpWithGps(bytes: Uint8Array): [number, number] | null {
  const start = find(bytes, XMP_START, 0, SEARCH_LIMIT);
  if (start < 0) return null;
  const end = find(bytes, XMP_END, start, SEARCH_LIMIT);
  if (end < 0) return null;
  return find(bytes, GPS_TEXT, start, end) >= 0 ? [start, end + XMP_END.length] : null;
}

export function hasGps(bytes: Uint8Array): boolean {
  return (gpsBlock(bytes)?.entries ?? 0) > 0 || xmpWithGps(bytes) !== null;
}

/** A copy without the position, or null when there is none. */
export function gpsBlanked(bytes: Uint8Array): Uint8Array | null {
  const block = gpsBlock(bytes);
  const xmp = xmpWithGps(bytes);
  if (!xmp && !(block && block.entries > 0)) return null;
  const copy = bytes.slice();
  if (block && block.entries > 0) {
    for (const [start, size] of block.values) copy.fill(0, start, start + size);
    // No entries left, no next block.
    copy.fill(0, block.at, block.at + 2 + block.entries * 12 + 4);
  }
  // Spaces: XMP readers skip them, and the file keeps its size.
  if (xmp) copy.fill(0x20, xmp[0], xmp[1]);
  return copy;
}
