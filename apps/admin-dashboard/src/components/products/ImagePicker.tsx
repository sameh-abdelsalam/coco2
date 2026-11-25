import { useRef } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { cn } from 'cn';
import { IMAGE_ACCEPT, isAcceptedImage } from '@/lib/images';

/** Small image slot (a variant's image): shows the picked image with a remove button, or a button to pick one. */
export function ImagePicker({
  src,
  onPick,
  onClear,
  label,
  size = 'w-12 h-12',
}: {
  src?: string;
  onPick: (url: string) => void;
  onClear: () => void;
  label: string;
  size?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className={cn('relative shrink-0', size)}>
      {src ? (
        <>
          <img src={src} alt={label} className="w-full h-full object-cover rounded-icon border border-[#C5CED9]" />
          <button
            type="button"
            onClick={onClear}
            aria-label={`إزالة ${label}`}
            className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-white border border-[#C5CED9] text-rose-600 flex items-center justify-center cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => ref.current?.click()}
          aria-label={label}
          className="motion-micro w-full h-full rounded-icon border border-dashed border-[#AAB6C5] bg-white text-[#68778A] hover:bg-[#F1F4F7] flex items-center justify-center cursor-pointer"
        >
          <ImagePlus className="w-4 h-4" />
        </button>
      )}
      <input
        ref={ref}
        type="file"
        accept={IMAGE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file && isAcceptedImage(file)) onPick(URL.createObjectURL(file));
        }}
      />
    </div>
  );
}
