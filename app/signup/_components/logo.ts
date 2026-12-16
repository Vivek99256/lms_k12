export const LOGO_ACCEPT = 'image/png,image/jpeg,image/webp';

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_SOURCE_BYTES = 5 * 1024 * 1024;
const MAX_EDGE_PX = 512;

/**
 * Validates a chosen logo and shrinks it to at most 512px on its longest side, returning a data URI.
 * Shrinking keeps the upload small; the server still re-checks type and size and accepts only image bytes.
 * Throws an Error whose message is safe to show.
 */
export async function prepareLogo(file: File): Promise<string> {
  if (!ALLOWED_TYPES.has(file.type)) throw new Error('Choose a PNG, JPEG or WebP image.');
  if (file.size > MAX_SOURCE_BYTES) throw new Error('The logo must be 5 MB or smaller.');

  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('We could not read that image. Try another one.'));
      img.src = url;
    });

    const scale = Math.min(1, MAX_EDGE_PX / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('We could not process that image. Try another one.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    // Browsers without WebP encoding quietly return PNG, which the server also accepts.
    return canvas.toDataURL('image/webp', 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}
