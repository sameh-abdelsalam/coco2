import React from 'react';
import { Gift, Info, Palette, Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { openPage } from '@/lib/notify';

const WAYS = [
  { icon: Sparkles, title: 'بأداة الذكاء الاصطناعي', text: 'اربط ChatGPT أو Claude أو Gemini، واطلب التعديل بكلامك العادي.' },
  { icon: Palette, title: 'مثل متجر يعجبك', text: 'ضع رابط متجر وصورًا منه، ويصمم فريق المنصة متجرك بالأسلوب نفسه.' },
];

/**
 * First card of the "store style" tab (owner 2026-12-07): the gift that comes with the yearly
 * subscription, its two ways (an AI tool, or the platform team copying a store the merchant likes),
 * and, for a store without a subscription, the way to subscribe. Both ways stay locked until then.
 */
export const StyleGiftCard: React.FC<{ subscribed: boolean }> = ({ subscribed }) => (
  <Card
    icon={Gift}
    title="تصميم متجرك هدية مع الاشتراك"
    description="طريقتان لتغيير شكل متجرك، مجانًا مع أي باقة ودون أي تكلفة إضافية."
    aside={<span className="px-2.5 py-1 rounded-badge bg-[#0F9D58] text-white text-xs font-medium">مجانًا مع أي باقة</span>}
  >
    <div className="grid gap-2 sm:grid-cols-2">
      {WAYS.map(({ icon: Icon, title, text }) => (
        <div key={title} className="flex items-start gap-2.5 p-3 rounded-container border border-[#D9F2E4] bg-[#F4FBF7]">
          <Icon className="w-5 h-5 mt-0.5 shrink-0 text-[#0F9D58]" aria-hidden />
          <div>
            <p className="text-sm font-medium text-[#333333]">{title}</p>
            <p className="text-xs text-[#555555] mt-0.5 leading-relaxed">{text}</p>
          </div>
        </div>
      ))}
    </div>
    {!subscribed && (
      <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-3 p-3 rounded-container border border-amber-200 bg-amber-50 text-amber-900 text-sm">
        <span className="flex items-start gap-2">
          <Info className="w-4 h-4 mt-0.5 shrink-0" />
          الطريقتان متاحتان للمتاجر المشتركة فقط.
        </span>
        <button
          type="button"
          onClick={() => openPage('/settings/subscription')}
          className="motion-micro motion-press px-3 py-1.5 rounded-control bg-[#0F9D58] text-white hover:bg-[#0B5E3B] text-xs font-medium cursor-pointer"
        >
          اشترك الآن
        </button>
      </div>
    )}
  </Card>
);
