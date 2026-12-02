// Photos are redrawn on the phone before they are sent: smaller (a 12 MB photo
// becomes a few hundred KB), and without what the camera writes in the file
// (EXIF: GPS position, date, phone model). Redrawing keeps only the pixels.

/** Size of the original file a member can pick. */
export const MAX_PHOTO_SIZE_MB = 20;

/** Longest side, in pixels. */
export const PHOTO_SIDE = { avatar: 800, photo: 1600 } as const;

const QUALITY = 0.82;

export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

// An <img> follows the orientation written by the camera (all browsers since 2020).
async function decode(file: Blob): Promise<{ image: HTMLImageElement; done: () => void } | null> {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return { image, done: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

function encode(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(resolve, type, QUALITY));
}

/** Null when the file is not a picture this browser can read. */
export async function preparePhoto(file: File, maxSide: number): Promise<Blob | null> {
  if (!file.type.startsWith('image/') || file.size > MAX_PHOTO_SIZE_MB * 1024 * 1024) return null;
  const decoded = await decode(file);
  if (!decoded) return null;
  try {
    const { width, height } = fitWithin(decoded.image.naturalWidth, decoded.image.naturalHeight, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    // A JPEG has no transparency: white rather than black behind a transparent PNG.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.drawImage(decoded.image, 0, 0, width, height);
    // Asked for a format it cannot write, a browser gives a PNG.
    const webp = await encode(canvas, 'image/webp');
    if (webp?.type === 'image/webp') return webp;
    const jpeg = await encode(canvas, 'image/jpeg');
    return jpeg?.type === 'image/jpeg' ? jpeg : null;
  } finally {
    decoded.done();
  }
}
