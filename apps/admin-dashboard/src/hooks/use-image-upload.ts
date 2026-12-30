import { useState } from 'react';
import { MAX_IMAGE_MB, isAcceptedImage } from '@/lib/images';
import { errorMessage } from '@/lib/api/client';
import { uploadImage } from '@/lib/api/uploads-api';
import { countWords } from '@/lib/count-words';
import { notify } from '@/lib/notify';

let onTheWay = 0;
/** Pictures still on their way, whatever picker started them: a form saved now would lose them. */
export const imagesUploading = () => onTheWay > 0;

/**
 * Uploads picked images right away and returns their saved addresses, for every image picker
 * (product images, variant images, category image). Files outside the limits in `lib/images.ts`
 * are skipped with a notification; `uploading` is the number of images still on the way.
 * `max` keeps the first good ones; `onEach` gets each address as it arrives, so a page that counts
 * its pictures with `uploading` never counts short while a batch is on its way.
 */
export function useImageUpload() {
  const [uploading, setUploading] = useState(0);

  const upload = async (files: File[], max = Infinity, onEach?: (url: string) => void): Promise<string[]> => {
    // The same file picked twice in one batch uploads once.
    const seen = new Set<string>();
    let skipped = 0;
    const good = files.filter((f) => {
      const key = `${f.name}:${f.size}:${f.lastModified}`;
      if (seen.has(key)) return false; // a duplicate is not a refused file: no warning for it
      seen.add(key);
      if (!isAcceptedImage(f)) skipped++;
      return isAcceptedImage(f);
    });
    const accepted = good.slice(0, Math.max(0, max));
    if (skipped) notify.warning(`تم تجاهل ${countWords(skipped, 'file', true)}`, { description: `الصيغة غير مدعومة أو الحجم أكبر من ${MAX_IMAGE_MB} ميجابايت.` });
    setUploading((n) => n + accepted.length);
    onTheWay += accepted.length;
    const urls: string[] = [];
    for (const file of accepted) {
      try {
        const url = await uploadImage(file);
        urls.push(url);
        onEach?.(url);
      } catch (e) {
        notify.error('تعذّر رفع الصورة', { description: errorMessage(e) });
      } finally {
        setUploading((n) => n - 1);
        onTheWay--;
      }
    }
    return urls;
  };

  return { upload, uploading };
}
