import { api, ApiError } from '@/lib/api/client';

/**
 * Product and category images (services/api internal/uploads, storefront plan S1b). The browser
 * makes two sizes before sending (large for product pages, small for lists), as WebP, or JPEG on
 * a white background where the browser cannot make WebP; the server checks and stores them in
 * Cloudflare R2 and returns their addresses.
 */

const LARGE_SIDE = 1600;
const SMALL_SIDE = 480;

async function resized(bitmap: ImageBitmap, maxSide: number, jpegOnly = false): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
  const webp = jpegOnly ? null : await encode('image/webp');
  if (webp && webp.type === 'image/webp') return webp;
  // JPEG has no transparency: paint white behind the image first.
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const jpeg = await encode('image/jpeg');
  if (!jpeg) throw new Error('encode');
  return jpeg;
}

const readBitmap = (file: Blob) =>
  createImageBitmap(file).catch(() => {
    throw new ApiError(422, 'invalid_image', 'الملف ليس صورة سليمة. اختر صورة JPG أو PNG أو WebP.');
  });

/** A picked picture ready for a chat: JPEG, the one kind WhatsApp, Messenger and Instagram all take. */
export async function chatImage(file: Blob): Promise<Blob> {
  const bitmap = await readBitmap(file);
  try {
    return await resized(bitmap, LARGE_SIDE, true);
  } finally {
    bitmap.close();
  }
}

/** Copies a picture of another website to the store's own pictures and returns its address (moving a store in). */
export const importImage = async (url: string) => uploadImage(await api<Blob>('POST', '/admin/uploads/fetch', { url }, { readOnly: true, blob: true }));

/** Uploads one picked image and returns the address to save on the product or category. */
export async function uploadImage(file: Blob): Promise<string> {
  const bitmap = await readBitmap(file);
  try {
    const [large, small] = await Promise.all([resized(bitmap, LARGE_SIDE), resized(bitmap, SMALL_SIDE)]);
    const form = new FormData();
    form.append('large', large, 'large');
    form.append('small', small, 'small');
    const res = await api<{ url: string; thumbUrl: string }>('POST', '/admin/uploads/images', form);
    return res.url;
  } finally {
    bitmap.close();
  }
}
