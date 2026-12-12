import { useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { faqs, type Faq as FaqEntry } from '../content';
import { withBrand } from './BrandName';

function FaqItem({ faq }: { faq: FaqEntry }) {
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
        <span className="text-lg text-[#333333]">{withBrand(faq.question)}</span>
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
            <div className="px-6 pb-6 pt-2 text-[#555555] leading-relaxed text-right">{withBrand(faq.answer)}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Faq() {
  return (
    <section id="faq" className="py-24 bg-white">
      <div className="page-wrap text-right">
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl mb-6 text-[#333333]">الأسئلة الشائعة</h2>
          <p className="text-[#555555] text-lg">إجابات مختصرة عن أكثر ما يسأل عنه التجار.</p>
        </div>
        <div className="space-y-4">
          {faqs.map((faq) => (
            <FaqItem key={faq.question} faq={faq} />
          ))}
        </div>
      </div>
    </section>
  );
}
