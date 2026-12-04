import React, { useRef, useState } from 'react';
import { Gift, ImagePlus, Info, Link2, Palette, Upload, X } from 'lucide-react';
import { cn } from 'cn';
import { inputCls } from '@/components/common/form';
import { Card } from '@/components/ui/card';
import { IMAGE_ACCEPT, isAcceptedImage } from '@/lib/images';

const MAX_SHOTS = 5;

/** Until subscriptions exist, the merchant is on the free plan, which cannot request a design. */
const IS_FREE_PLAN = true;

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
      <Card icon={Palette} title="تصميم متجرك مثل متجر يعجبك" description="ضع رابط متجر يعجبك وصورًا منه، ويصمم فريق المنصة متجرك بالأسلوب نفسه دون أي تكلفة إضافية.">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-badge bg-[#EAF7F0] text-[#0B5E3B] text-xs font-bold">
          <Gift className="w-3.5 h-3.5" />
          مجانًا مع أي باقة
        </span>
      </Card>

      {IS_FREE_PLAN && (
        <div role="status" className="flex items-start gap-2 p-3 rounded-container border border-amber-200 bg-amber-50 text-amber-900 text-sm font-bold">
          <Info className="w-4 h-4 mt-0.5 shrink-0" />
          أنت على الخطة المجانية، ولا يمكنك طلب تصميم متجر.
        </div>
      )}

      <Card icon={Link2} title="ضع رابط متجر يعجبك" description="أي متجر يعجبك تصميمه، انسخ رابطه وضعه هنا.">
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          disabled={IS_FREE_PLAN}
          dir="ltr"
          placeholder="https://example.com"
          aria-label="رابط المتجر"
          className={cn(inputCls, 'max-w-xl text-right font-mono disabled:opacity-60 disabled:cursor-not-allowed')}
        />
      </Card>

      <Card icon={ImagePlus} title="ارفع صورًا منه" description={`لقطات شاشة للصفحة الرئيسية وصفحة المنتج، حتى ${MAX_SHOTS} صور.`}>
        <div className="flex flex-wrap gap-2">
          {shots.map((src, i) => (
            <div key={src} className="relative w-24 h-24">
              <img src={src} alt={`لقطة ${i + 1}`} className="w-full h-full object-cover rounded-container border border-[#C8C8C8]" />
              <button
                type="button"
                onClick={() => setShots((prev) => prev.filter((x) => x !== src))}
                aria-label={`حذف اللقطة ${i + 1}`}
                className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-full bg-white border border-[#A8A8A8] text-rose-600 flex items-center justify-center cursor-pointer"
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
              className="motion-micro w-24 h-24 rounded-container border border-dashed border-[#0F9D58] bg-[#EAF7F0]/40 hover:bg-[#EAF7F0] text-[#0B5E3B] flex flex-col items-center justify-center gap-1 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
      </Card>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={IS_FREE_PLAN || !link.trim() || shots.length === 0}
          className="motion-micro motion-press px-6 py-2.5 bg-[#0F9D58] text-white hover:bg-[#0B5E3B] text-sm font-bold rounded-control cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          اطلب التصميم
        </button>
      </div>
    </div>
  );
};
