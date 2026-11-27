import { useRef, type Dispatch, type SetStateAction } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Step } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { useImageUpload } from '@/hooks/use-image-upload';
import { IMAGE_ACCEPT, MAX_IMAGE_MB } from '@/lib/images';

/** Step 2 of the product form: pick several images (uploaded at once); the first one is the main image. */
export function ProductImagesStep({ images, setImages }: { images: string[]; setImages: Dispatch<SetStateAction<string[]>> }) {
  const input = useRef<HTMLInputElement>(null);
  const { upload, uploading } = useImageUpload();

  const addImages = (files: FileList | null) => {
    if (!files) return;
    void upload(Array.from(files)).then((urls) => setImages((prev) => [...prev, ...urls]));
  };

  return (
    <Step n={2} title="صور المنتج" hint={`صيغ JPG أو PNG أو WebP، بحد أقصى ${MAX_IMAGE_MB} ميجابايت للصورة. تُرفع الصورة فور اختيارها.`}>
      <div className="flex flex-wrap gap-2">
        {images.map((src, i) => (
          <div key={src} className="relative w-24 h-24">
            <img src={src} alt={`صورة ${i + 1}`} className="w-full h-full object-cover rounded-container border border-[#E6E6E6]" />
            {i === 0 ? (
              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-badge bg-[#E60000] text-white text-[11.5px] font-bold">الرئيسية</span>
            ) : (
              <button
                type="button"
                onClick={() => setImages((prev) => [src, ...prev.filter((x) => x !== src)])}
                className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-badge bg-white/90 text-[#333333] text-[11.5px] font-bold border border-[#E6E6E6] cursor-pointer"
              >
                اجعلها الرئيسية
              </button>
            )}
            <button
              type="button"
              onClick={() => setImages((prev) => prev.filter((x) => x !== src))}
              aria-label={`حذف الصورة ${i + 1}`}
              className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-full bg-white border border-[#E6E6E6] text-rose-600 flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <div key={`uploading-${i}`} className="w-24 h-24 rounded-container border border-[#E6E6E6] bg-white flex items-center justify-center" aria-label="جارٍ رفع الصورة">
            <DotsSpinner />
          </div>
        ))}
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="motion-micro w-24 h-24 rounded-container border border-dashed border-[#E60000] bg-[#F2F2F2]/40 hover:bg-[#F2F2F2] text-[#BD0000] flex flex-col items-center justify-center gap-1 text-xs font-bold cursor-pointer"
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
      <p className="text-[12.5px] text-[#737373]">الصورة الأولى هي التي تظهر في المتجر وفي قائمة المنتجات.</p>
    </Step>
  );
}
