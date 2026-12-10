/** Uploaded pictures are redrawn as a square this many pixels wide (sharp on high-DPI screens). */
export const ICON_IMAGE_PX = 128;
export const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
/** Larger pictures are refused before drawing: a small file can unpack to gigabytes of pixels. */
const MAX_SOURCE_PIXELS = 40_000_000;

export type FitMode = 'fill' | 'fit';

/** Loads a picture the user chose. Rejects files that aren't images the browser can read. */
export function loadImageFile(file: File): Promise<HTMLImageElement> {
  if (!file.type.startsWith('image/')) return Promise.reject(new Error('Choose a picture file (PNG, JPEG, WebP, SVG…).'));
  if (file.size > MAX_SOURCE_BYTES) return Promise.reject(new Error('That picture is over 10 MB. Choose a smaller one.'));
  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (img.naturalWidth * img.naturalHeight > MAX_SOURCE_PIXELS) {
        reject(new Error('That picture is too large (over 40 megapixels). Choose a smaller one.'));
        return;
      }
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("This picture can't be opened. Try a PNG or JPEG."));
    };
    img.src = url;
  });
}

/**
 * Redraws a picture as a small square WebP (PNG where the browser can't write WebP).
 * `fill` crops it to cover the square; `fit` shows all of it, leaving the rest clear.
 * Redrawing also strips anything but pixels, such as scripts in an SVG.
 */
export function renderIconImage(img: HTMLImageElement, mode: FitMode): string {
  const size = ICON_IMAGE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error("This browser can't resize pictures.");
  // SVGs without a set size report 0×0
  const w = img.naturalWidth || size;
  const h = img.naturalHeight || size;
  const scale = mode === 'fill' ? Math.max(size / w, size / h) : Math.min(size / w, size / h);
  const dw = w * scale;
  const dh = h * scale;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
  try {
    const webp = canvas.toDataURL('image/webp', 0.86);
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
  } catch {
    throw new Error("This picture can't be used. Try a PNG or JPEG.");
  }
}
