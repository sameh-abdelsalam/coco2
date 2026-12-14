import { useRef } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { cn } from 'cn';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { useImageUpload } from '@/hooks/use-image-upload';
import { IMAGE_ACCEPT } from '@/lib/images';

/** Small image slot (a variant's image): shows the picked image with a remove button, or a button to pick one. The image is uploaded as soon as it is picked. */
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
  const { upload, uploading } = useImageUpload();
  return (
    <div className={cn('relative shrink-0', size)}>
      {uploading > 0 ? (
        <div className="w-full h-full rounded-icon border border-[var(--c-line)] bg-[var(--c-surface)] flex items-center justify-center" aria-label="جارٍ رفع الصورة">
          <DotsSpinner />
        </div>
      ) : src ? (
        <>
          <img src={src} alt={label} className="w-full h-full object-cover rounded-icon border border-[var(--c-line)]" />
          <button
            type="button"
            onClick={onClear}
            aria-label={`إزالة ${label}`}
            className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-icon bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-rose-600 flex items-center justify-center cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => ref.current?.click()}
          aria-label={label}
          className="motion-micro w-full h-full rounded-icon border border-dashed border-[var(--c-line-strong)] bg-[var(--c-surface)] text-[var(--c-muted)] hover:bg-[var(--c-brand-soft)] flex items-center justify-center cursor-pointer"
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
          if (file) void upload([file]).then(([url]) => url && onPick(url));
        }}
      />
    </div>
  );
}
