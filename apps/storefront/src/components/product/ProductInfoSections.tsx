import React, { useState } from 'react';
import { Award, ChevronDown, RotateCcw, ShieldCheck, Sparkles, Truck } from 'lucide-react';
import { LimeSectionDivider } from '../LimeSectionDivider';
import { SectionBackgroundTitle } from '../SectionBackgroundTitle';
import type { WebsiteProduct } from '../../services/productService';

interface InfoAccordionProps {
  icon: React.ReactNode;
  title: string;
  hint: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

/** One collapsible block of the product's details. */
const InfoAccordion: React.FC<InfoAccordionProps> = ({ icon, title, hint, open, onToggle, children }) => (
  <div className="w-full rounded-xl sm:rounded-2xl border border-white/[0.07] bg-white/[0.02] overflow-hidden transition-all scroll-mt-24">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="w-full p-4 sm:p-5 flex items-center justify-between text-right gap-3 cursor-pointer hover:bg-white/[0.03] transition-colors"
    >
      <div className="flex items-center gap-3">
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
          open ? 'bg-[#d8f946] text-black' : 'bg-white/5 text-[#d8f946]'
        }`}>
          {icon}
        </div>
        <div>
          <h3 className="text-sm sm:text-base font-bold text-white">{title}</h3>
          <span className="text-[11px] text-neutral-400">{hint}</span>
        </div>
      </div>
      <div className={`w-7 h-7 rounded-full bg-white/5 flex items-center justify-center shrink-0 text-neutral-400 transition-transform duration-300 ${
        open ? 'rotate-180 bg-[#d8f946] text-black' : ''
      }`}>
        <ChevronDown className="w-4 h-4" />
      </div>
    </button>
    <div className={open ? 'block transition-opacity duration-150' : 'hidden'}>
      {children}
    </div>
  </div>
);

const TextBody: React.FC<{ text: string }> = ({ text }) => (
  <div className="px-4 pb-5 sm:px-5 sm:pb-6 pt-2 text-xs sm:text-sm text-neutral-300 leading-relaxed border-t border-white/[0.05] bg-black/20">
    <p className="whitespace-pre-line leading-relaxed">{text}</p>
  </div>
);

const BENEFIT_ICONS = [Truck, ShieldCheck, RotateCcw, Award];

interface ProductInfoSectionsProps {
  product: WebsiteProduct;
  brandName: string;
}

/** Details, policies, reasons, questions and purchase services, each shown only when it has data. */
export const ProductInfoSections: React.FC<ProductInfoSectionsProps> = ({ product, brandName }) => {
  const [open, setOpen] = useState<Record<string, boolean>>({ details: true });
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const toggle = (key: string) => setOpen((prev) => ({ ...prev, [key]: !prev[key] }));
  const details = product.fullDescription || product.shortDescription || product.subtitle || product.title;

  return (
    <div className="relative w-full mt-4 sm:mt-6">
      <SectionBackgroundTitle title="التفاصيل" subtitle="تفاصيل وضمانات المنتج" />

      <div className="relative z-10 w-full space-y-3 px-3 sm:px-5">
        <InfoAccordion
          icon={<Sparkles className="w-4 h-4" />}
          title="تفاصيل المنتج ومواصفات القطعة"
          hint="الخامات، القصات، والوصف الدقيق"
          open={!!open.details}
          onToggle={() => toggle('details')}
        >
          <TextBody text={details} />
        </InfoAccordion>

        {product.shippingPolicy.trim() !== '' && (
          <>
            <LimeSectionDivider />
            <InfoAccordion
              icon={<Truck className="w-4 h-4" />}
              title="سياسة الشحن ومواعيد التوصيل"
              hint="الشحن لجميع المحافظات"
              open={!!open.shipping}
              onToggle={() => toggle('shipping')}
            >
              <TextBody text={product.shippingPolicy} />
            </InfoAccordion>
          </>
        )}

        {product.returnPolicy.trim() !== '' && (
          <>
            <LimeSectionDivider />
            <InfoAccordion
              icon={<RotateCcw className="w-4 h-4" />}
              title="سياسة الاستبدال والاسترجاع والضمان"
              hint="شروط الاستبدال والاسترجاع"
              open={!!open.returns}
              onToggle={() => toggle('returns')}
            >
              <TextBody text={product.returnPolicy} />
            </InfoAccordion>
          </>
        )}

        {product.whyProduct.length > 0 && (
          <>
            <LimeSectionDivider />
            <div className="w-full">
              <div className="flex items-center gap-2.5 px-1 mb-3">
                <div className="w-7 h-7 rounded-lg bg-white/5 flex items-center justify-center text-[#d8f946]">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white">لماذا تختار هذا المنتج؟</h3>
                  <span className="text-[11px] text-neutral-400">مميزات ومواصفات تصنيع فريدة</span>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {product.whyProduct.map((point, idx) => (
                  <div key={idx} className="flex items-start gap-3 p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.07]">
                    <div className="w-7 h-7 shrink-0 rounded-full bg-[#d8f946] text-black font-extrabold flex items-center justify-center text-xs mt-0.5">
                      {idx + 1}
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-white mb-0.5">{point.title}</h4>
                      {point.desc && <p className="text-xs text-neutral-400 leading-relaxed">{point.desc}</p>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {product.faqs.length > 0 && (
          <>
            <LimeSectionDivider />
            <InfoAccordion
              icon={<Award className="w-4 h-4" />}
              title="الأسئلة الشائعة والإجابات"
              hint="إجابات سريعة عن المنتج والطلب"
              open={!!open.faqs}
              onToggle={() => toggle('faqs')}
            >
              <div className="px-4 pb-5 sm:px-5 sm:pb-6 pt-3 border-t border-white/[0.05] bg-black/20 flex flex-col gap-2.5">
                {product.faqs.map((faq, idx) => {
                  const isFaqOpen = openFaqIndex === idx;
                  return (
                    <div key={idx} className="w-full rounded-xl bg-white/[0.03] border border-white/5 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setOpenFaqIndex((prev) => (prev === idx ? null : idx))}
                        aria-expanded={isFaqOpen}
                        className="w-full p-3 sm:p-4 flex items-center justify-between text-right gap-3 cursor-pointer hover:bg-white/[0.02]"
                      >
                        <span className="text-xs sm:text-sm font-semibold text-white">{faq.question}</span>
                        <ChevronDown className={`w-4 h-4 text-neutral-400 transition-transform duration-300 ${isFaqOpen ? 'rotate-180 text-[#d8f946]' : ''}`} />
                      </button>
                      <div className={isFaqOpen ? 'block transition-opacity duration-150' : 'hidden'}>
                        <div className="px-3.5 pb-4 pt-1 text-xs text-neutral-300 leading-relaxed border-t border-white/[0.03] bg-black/30">
                          {faq.answer}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </InfoAccordion>
          </>
        )}

        {product.benefits.length > 0 && (
          <>
            <LimeSectionDivider />
            <div className="w-full">
              <div className="flex items-center gap-2.5 px-1 mb-3">
                <div className="w-7 h-7 rounded-lg bg-white/5 flex items-center justify-center text-[#d8f946]">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    خدمات ومزايا الشراء{brandName ? ` من ${brandName}` : ''}
                  </h3>
                  <span className="text-[11px] text-neutral-400">مزايا الطلب من المتجر</span>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {product.benefits.map((benefit, idx) => {
                  const Icon = BENEFIT_ICONS[idx % BENEFIT_ICONS.length];
                  return (
                    <div key={idx} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.07] flex flex-col gap-2 group hover:border-[#d8f946]/30 transition-colors">
                      <div className="w-9 h-9 rounded-lg bg-[#d8f946]/10 border border-[#d8f946]/20 text-[#d8f946] flex items-center justify-center">
                        <Icon className="w-4 h-4" />
                      </div>
                      <h4 className="text-xs sm:text-sm font-bold text-white group-hover:text-[#d8f946] transition-colors">{benefit.title}</h4>
                      <p className="text-[11px] text-neutral-400 leading-relaxed">{benefit.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
