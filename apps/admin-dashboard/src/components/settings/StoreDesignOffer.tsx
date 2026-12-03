import React, { useRef, useState } from 'react';
import { Gift, ImagePlus, Info, Link2, Palette, Upload, X } from 'lucide-react';
import { cn } from 'cn';
import { inputCls } from '@/components/common/form';
import { IMAGE_ACCEPT, isAcceptedImage } from '@/lib/images';

const MAX_SHOTS = 5;

/** Until subscriptions exist, the merchant is on the free plan, which cannot request a design. */
const IS_FREE_PLAN = true;

const StepCard: React.FC<{ n: number; icon: React.ElementType; title: string; hint: string; children?: React.ReactNode }> = ({ n, icon: Icon, title, hint, children }) => (
  <section className="bg-white rounded-surface border border-[#D4D4D4] shadow-xs p-4 sm:p-5 space-y-3">
    <header className="flex items-start gap-3">
      <span className="w-9 h-9 shrink-0 rounded-icon bg-[#F2F2F2] text-[#000000] flex items-center justify-center">
        <Icon className="w-4 h-4" />
      </span>
      <div className="min-w-0">
        <h3 className="text-sm sm:text-base font-bold text-[#000000]">
          الخطوة {n}: {title}
        </h3>
        <p className="text-xs text-[#000000] mt-0.5 leading-relaxed">{hint}</p>
      </div>
    </header>
    {children}
  </section>
);

/** "Store style" tab: a special offer to design the merchant's store like a store they like. */
export const StoreDesignOffer: React.FC = () => {
  const [link, setLink] = useState('');
  const [shots, setShots] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const urls = Array.from(files)
      .filter(isAcceptedImage)
      .map((f) => URL.createObjectURL(f));
    setShots((prev) => [...prev, ...urls].slice(0, MAX_SHOTS));
  };

  return (
    <div className="motion-stagger space-y-3">
      <section className="bg-white rounded-surface border border-[#D4D4D4] shadow-xs p-4 sm:p-5">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-badge bg-[#F2F2F2] text-[#000000] text-xs font-bold">
          <Gift className="w-3.5 h-3.5" />
          مجانًا مع أي باقة
        </span>
        <h2 className="text-lg sm:text-xl font-bold text-[#000000] mt-3">تصميم متجرك مثل متجر يعجبك</h2>
        <p className="text-sm text-[#000000] mt-1">التصميم مجاني عند اشتراكك في أي باقة.</p>
      </section>

      {IS_FREE_PLAN && (
        <div role="status" className="flex items-start gap-2 p-3 rounded-container border border-[#1DB954] bg-[#F2F2F2] text-[#000000] text-sm font-bold">
          <Info className="w-4 h-4 mt-0.5 shrink-0" />
          أنت على الخطة المجانية، ولا يمكنك طلب تصميم متجر.
        </div>
      )}

      <StepCard n={1} icon={Link2} title="ضع رابط متجر يعجبك" hint="أي متجر يعجبك تصميمه، انسخ رابطه وضعه هنا.">
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          disabled={IS_FREE_PLAN}
          dir="ltr"
          placeholder="https://example.com"
          aria-label="رابط المتجر"
          className={cn(inputCls, 'max-w-xl text-right font-mono disabled:opacity-60 disabled:cursor-not-allowed')}
        />
      </StepCard>

      <StepCard n={2} icon={ImagePlus} title="ارفع صورًا منه" hint={`لقطات شاشة للصفحة الرئيسية وصفحة المنتج، حتى ${MAX_SHOTS} صور.`}>
        <div className="flex flex-wrap gap-2">
          {shots.map((src, i) => (
            <div key={src} className="relative w-24 h-24">
              <img src={src} alt={`لقطة ${i + 1}`} className="w-full h-full object-cover rounded-container border border-[#D4D4D4]" />
              <button
                type="button"
                onClick={() => setShots((prev) => prev.filter((x) => x !== src))}
                aria-label={`حذف اللقطة ${i + 1}`}
                className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-full bg-white border border-[#1ED760] text-[#000000] flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          {shots.length < MAX_SHOTS && (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={IS_FREE_PLAN}
              className="motion-micro w-24 h-24 rounded-container border border-dashed border-[#1ED760] bg-[#F2F2F2] hover:bg-[#F2F2F2] text-[#000000] flex flex-col items-center justify-center gap-1 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Upload className="w-5 h-5" />
              أضف صورة
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={IMAGE_ACCEPT}
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
      </StepCard>

      <StepCard n={3} icon={Palette} title="فريق المنصة يصمم متجرك" hint="يصمم فريق المنصة متجرك بالأسلوب نفسه، دون أي تكلفة إضافية." />

      <div className="flex justify-end">
        <button
          type="button"
          disabled={IS_FREE_PLAN || !link.trim() || shots.length === 0}
          className="motion-micro motion-press px-6 py-2.5 bg-[#1DB954] text-[#000000] hover:bg-[#1ED760] text-sm font-bold rounded-control cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          اطلب التصميم
        </button>
      </div>
    </div>
  );
};
