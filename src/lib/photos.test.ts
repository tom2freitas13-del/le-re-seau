import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fitWithin, preparePhoto, MAX_PHOTO_SIZE_MB } from './photos';

describe('fitting a picture within a size', () => {
  it('keeps small pictures as they are', () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it('shrinks the longest side, keeping the shape', () => {
    expect(fitWithin(4032, 3024, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3024, 4032, 1600)).toEqual({ width: 1200, height: 1600 });
  });

  it('never gives an empty side', () => {
    expect(fitWithin(10_000, 3, 1000)).toEqual({ width: 1000, height: 1 });
  });
});

describe('preparing a photo before it leaves the phone', () => {
  // jsdom can neither decode nor draw pictures: the browser parts are stood in for.
  let canWrite: string[];
  let decodes: boolean;
  let canvas: { width: number; height: number; type?: string; quality?: number };

  beforeEach(() => {
    canWrite = ['image/webp', 'image/jpeg'];
    decodes = true;
    canvas = { width: 0, height: 0 };
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:photo');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true, value: () => (decodes ? Promise.resolve() : Promise.reject(new Error('EncodingError'))),
    });
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(4032);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(3024);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done, type, quality) {
      canvas = { width: this.width, height: this.height, type, quality };
      // A browser that cannot write a format gives a PNG instead.
      done(new Blob(['pixels'], { type: type && canWrite.includes(type) ? type : 'image/png' }));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (HTMLImageElement.prototype as { decode?: unknown }).decode;
  });

  const photo = (type = 'image/jpeg', bytes = 3_000_000) => new File([new Uint8Array(bytes)], 'IMG_0001.JPG', { type });

  it('redraws it smaller in WebP: what the camera wrote in the file, GPS position included, stays behind', async () => {
    const out = await preparePhoto(photo(), 1600);
    expect(out?.type).toBe('image/webp');
    expect(canvas).toMatchObject({ width: 1600, height: 1200, type: 'image/webp' });
  });

  it('writes a JPEG where the browser cannot write WebP', async () => {
    canWrite = ['image/jpeg'];
    expect((await preparePhoto(photo('image/png'), 800))?.type).toBe('image/jpeg');
    expect(canvas).toMatchObject({ width: 800, height: 600 });
  });

  it('refuses what the browser cannot read', async () => {
    decodes = false;
    expect(await preparePhoto(photo('image/heic'), 1600)).toBeNull();
  });

  it('refuses what is not a picture, or is far too heavy', async () => {
    expect(await preparePhoto(photo('application/pdf'), 1600)).toBeNull();
    expect(await preparePhoto(photo('image/jpeg', MAX_PHOTO_SIZE_MB * 1024 * 1024 + 1), 1600)).toBeNull();
    expect(canvas.type).toBeUndefined();
  });
});
