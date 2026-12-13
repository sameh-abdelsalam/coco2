import { useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { faqs, type Faq as FaqEntry } from '../content';
import { withBrand } from './BrandName';
import { kashida } from '../kashida';
import { useLang } from '../i18n';

function FaqItem({ faq }: { faq: FaqEntry }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="border border-[#C8C8C8] bg-white overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full px-6 py-5 text-start flex items-center justify-between gap-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand cursor-pointer"
        aria-expanded={open}
        aria-controls={panelId}
      >
        <span className="text-lg text-[#333333]">{withBrand(t(faq.question))}</span>
        <span
          className={`shrink-0 w-8 h-8 flex items-center justify-center transition-transform duration-300 ${open ? 'rotate-180 bg-brand text-white' : 'bg-brand-soft text-brand'}`}
        >
          <ChevronDown className="w-5 h-5" />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            role="region"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="px-6 pb-6 pt-2 text-[#555555] leading-relaxed text-start">{withBrand(t(faq.answer))}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Faq() {
  const { t } = useLang();
  return (
    <section id="faq" className="py-24 bg-white">
      <div className="page-wrap text-start">
        <div className="text-center mb-16">
          <h2 className="section-title text-4xl md:text-5xl mb-6 text-[#333333]">{kashida(t({ ar: 'الأسئلة الشائعة', en: 'Frequently asked questions' }))}</h2>
          <p className="text-[#555555] text-lg">{kashida(t({ ar: 'إجابات سريعة على أكتر حاجات بيسأل عنها التجار', en: 'Short answers to what merchants ask most' }))}</p>
        </div>
        <div className="space-y-4">
          {faqs.map((faq) => (
            <FaqItem key={faq.question.ar} faq={faq} />
          ))}
        </div>
      </div>
    </section>
  );
}
