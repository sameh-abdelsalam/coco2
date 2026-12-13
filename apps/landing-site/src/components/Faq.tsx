import { useId, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { ChevronDown } from 'lucide-react';
import { faqs, type Faq as FaqEntry } from '../content';
import { withBrand } from './BrandName';
import { kashida, kashidaParts } from '../kashida';
import { useLang } from '../i18n';

function FaqItem({ faq, open, onToggle }: { faq: FaqEntry; open: boolean; onToggle: () => void }) {
  const { t } = useLang();
  const Icon = faq.icon;
  const panelId = useId();
  return (
    <div className={`border bg-white overflow-hidden transition-colors duration-300 ${open ? 'border-brand/60' : 'border-[#C8C8C8]'}`}>
      <button
        onClick={onToggle}
        className="w-full px-4 py-3 sm:px-6 sm:py-4 text-start flex items-center gap-3 sm:gap-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand cursor-pointer"
        aria-expanded={open}
        aria-controls={panelId}
      >
        <span className="shrink-0 w-9 h-9 sm:w-11 sm:h-11 flex items-center justify-center bg-brand/20 text-[#4ADE80]">
          <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
        </span>
        <span className="flex-1 whitespace-nowrap text-[0.95rem] sm:text-lg text-[#333333]">{kashida(t(faq.question))}</span>
        <span
          className={`shrink-0 w-8 h-8 flex items-center justify-center transition-transform duration-300 ${open ? 'rotate-180 bg-brand text-white' : 'bg-brand-soft text-brand'}`}
        >
          <ChevronDown className="w-5 h-5" />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <m.div
            id={panelId}
            role="region"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 sm:ps-[5.25rem] sm:pe-6 pt-1 text-sm sm:text-base text-[#555555] leading-relaxed text-start">{withBrand(t(faq.answer))}</div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Faq() {
  const { t } = useLang();
  // One answer at a time: opening a question closes the one before it.
  const [open, setOpen] = useState(-1);
  return (
    <section id="faq" className="py-14 sm:py-24 bg-white">
      <div className="page-wrap text-start">
        <div className="text-center mb-8 sm:mb-16">
          <h2 className="section-title text-4xl md:text-5xl mb-6 text-[#333333]">{kashida(t({ ar: 'الأسئلة الشائعة', en: 'Frequently asked questions' }))}</h2>
          <p className="text-[#555555] text-lg">
            {kashidaParts(t({ ar: 'كل اللي محتاج تعرفه قبل ما تشترك، بإجابات واضحة وصريحة', en: 'All you need to know before you subscribe, in clear and honest answers' }))}
          </p>
        </div>
        <div className="space-y-2.5 sm:space-y-4">
          {faqs.map((faq, i) => (
            <FaqItem key={faq.question.ar} faq={faq} open={open === i} onToggle={() => setOpen(open === i ? -1 : i)} />
          ))}
        </div>
      </div>
    </section>
  );
}
