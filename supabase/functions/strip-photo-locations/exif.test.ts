// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { gpsBlanked, hasGps } from './exif';

// A small JPEG header with EXIF (little-endian TIFF): orientation 6, and a GPS
// block holding a latitude "N 46° 12' 30''".
function photo({ gps = true, xmp = '' } = {}): Uint8Array {
  const tiff: number[] = [];
  const u16 = (v: number) => tiff.push(v & 255, v >> 8);
  const u32 = (v: number) => tiff.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24);
  tiff.push(0x49, 0x49); u16(42); u32(8); // "II", 42, IFD0 at 8
  const entries = gps ? 2 : 1;
  u16(entries);
  u16(0x0112); u16(3); u32(1); u16(6); u16(0); // Orientation = 6
  const gpsAt = 8 + 2 + entries * 12 + 4;
  if (gps) { u16(0x8825); u16(4); u32(1); u32(gpsAt); }
  u32(0); // no next IFD
  if (gps) {
    const valuesAt = gpsAt + 2 + 2 * 12 + 4;
    u16(2);
    u16(0x0001); u16(2); u32(2); tiff.push(0x4e, 0, 0, 0); // LatitudeRef "N"
    u16(0x0002); u16(5); u32(3); u32(valuesAt); // Latitude, 3 rationals
    u32(0);
    for (const [n, d] of [[46, 1], [12, 1], [30, 1]]) { u32(n); u32(d); }
  }
  const exif = [...Buffer.from('Exif\0\0', 'latin1'), ...tiff];
  const app1 = [0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255, ...exif];
  const xmpBytes = xmp ? [...Buffer.from(`http://ns.adobe.com/xap/1.0/\0${xmp}`, 'latin1')] : [];
  const app1Xmp = xmp ? [0xff, 0xe1, (xmpBytes.length + 2) >> 8, (xmpBytes.length + 2) & 255, ...xmpBytes] : [];
  return new Uint8Array([0xff, 0xd8, ...app1, ...app1Xmp, 0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]);
}

const TIFF = 2 + 4 + 6; // SOI, APP1 header, "Exif\0\0"
const orientation = (b: Uint8Array) => b[TIFF + 8 + 2 + 8] | (b[TIFF + 8 + 2 + 9] << 8);
const contains = (b: Uint8Array, text: string) => Buffer.from(b).includes(Buffer.from(text, 'latin1'));

describe('blanking the position written by a camera', () => {
  it('finds it', () => {
    expect(hasGps(photo())).toBe(true);
    expect(hasGps(photo({ gps: false }))).toBe(false);
    expect(hasGps(new Uint8Array([1, 2, 3]))).toBe(false);
  });

  it('blanks the GPS block, and only it: same size, same orientation, same picture', () => {
    const before = photo();
    const after = gpsBlanked(before)!;
    expect(after).toHaveLength(before.length);
    expect(hasGps(after)).toBe(false);
    expect(orientation(after)).toBe(6);
    expect(Buffer.from(after.slice(-7))).toEqual(Buffer.from(before.slice(-7)));
    // The degrees (46) are gone from the file.
    const gpsBlock = after.slice(TIFF + 8 + 2 + 24 + 4);
    expect([...gpsBlock.slice(0, 2 + 24 + 4 + 24)].every(b => b === 0)).toBe(true);
    expect(before).not.toEqual(after);
  });

  it('also blanks a position written as text (XMP)', () => {
    const xmp = '<x:xmpmeta><rdf:Description exif:GPSLatitude="46,12.5N"/></x:xmpmeta>';
    const after = gpsBlanked(photo({ gps: false, xmp }))!;
    expect(contains(after, 'GPSLatitude')).toBe(false);
    expect(after).toHaveLength(photo({ gps: false, xmp }).length);
    expect(hasGps(after)).toBe(false);
  });

  it('leaves alone a file without a position', () => {
    expect(gpsBlanked(photo({ gps: false }))).toBeNull();
    expect(gpsBlanked(photo({ gps: false, xmp: '<x:xmpmeta><rdf:Description tiff:Make="Apple"/></x:xmpmeta>' }))).toBeNull();
  });

  it('never writes outside the file, even when the EXIF lies', () => {
    const broken = photo();
    broken[TIFF + 8 + 2 + 12 + 8] = 0xff; // GPS block "far away"
    broken[TIFF + 8 + 2 + 12 + 9] = 0xff;
    expect(() => gpsBlanked(broken)).not.toThrow();
  });
});
