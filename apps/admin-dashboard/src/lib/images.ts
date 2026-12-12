/** Image upload limits shared by every page that picks images (products, categories). */
export const MAX_IMAGE_MB = 8;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
/** Value for the `accept` attribute of image file inputs. */
export const IMAGE_ACCEPT = IMAGE_TYPES.join(',');

/** True when the file is a JPG, PNG or WebP image within the size limit. */
export const isAcceptedImage = (file: File) => IMAGE_TYPES.includes(file.type) && file.size > 0 && file.size <= MAX_IMAGE_MB * 1024 * 1024;
