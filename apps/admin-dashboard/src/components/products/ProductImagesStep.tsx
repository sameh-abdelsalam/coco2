import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Step } from '@/components/common/form';
import { IMAGE_ACCEPT, MAX_IMAGE_MB, isAcceptedImage } from '@/lib/images';

/** Step 2 of the product form: pick several images; the first one is the main image. */
export function ProductImagesStep({ images, setImages }: { images: string[]; setImages: Dispatch<SetStateAction<string[]>> }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  const addImages = (files: FileList | null) => {
    if (!files) return;
    const ok: string[] = [];
    let rejected = 0;
    Array.from(files).forEach((f) => {
      if (isAcceptedImage(f)) ok.push(URL.createObjectURL(f));
      else rejected++;
    });
    setImages((prev) => [...prev, ...ok]);
    setError(rejected ? `تم تجاهل ${rejected} ملف: الصيغة غير مدعومة أو الحجم أكبر من ${MAX_IMAGE_MB} ميجابايت.` : '');
  };

  return (
    <Step n={2} title="صور المنتج" hint={`صيغ JPG أو PNG أو WebP، بحد أقصى ${MAX_IMAGE_MB} ميجابايت للصورة. تُرفع الصور عند الحفظ.`}>
      <div className="flex flex-wrap gap-2">
        {images.map((src, i) => (
          <div key={src} className="relative w-24 h-24">
            <img src={src} alt={`صورة ${i + 1}`} className="w-full h-full object-cover rounded-container border border-[#C5CED9]" />
            {i === 0 ? (
              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-badge bg-[#00A844] text-white text-[10px] font-bold">الرئيسية</span>
            ) : (
              <button
                type="button"
                onClick={() => setImages((prev) => [src, ...prev.filter((x) => x !== src)])}
                className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-badge bg-white/90 text-[#17212F] text-[10px] font-bold border border-[#C5CED9] cursor-pointer"
              >
                اجعلها الرئيسية
              </button>
            )}
            <button
              type="button"
              onClick={() => setImages((prev) => prev.filter((x) => x !== src))}
              aria-label={`حذف الصورة ${i + 1}`}
              className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-full bg-white border border-[#C5CED9] text-rose-600 flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="motion-micro w-24 h-24 rounded-container border border-dashed border-[#00A844] bg-[#E5F5EB]/40 hover:bg-[#E5F5EB] text-[#007E33] flex flex-col items-center justify-center gap-1 text-xs font-bold cursor-pointer"
        >
          <ImagePlus className="w-5 h-5" />
          أضف صورة
        </button>
        <input
          ref={input}
          type="file"
          multiple
          accept={IMAGE_ACCEPT}
          className="hidden"
          onChange={(e) => {
            addImages(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      <p className="text-[11px] text-[#68778A]">الصورة الأولى هي التي تظهر في المتجر وفي قائمة المنتجات.</p>
      {error && <p className="text-xs text-rose-700">{error}</p>}
    </Step>
  );
}
