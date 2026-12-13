// How an order moves in four steps, so a first-time visitor understands the platform at once (owner, 2026-12-13).
import { PhoneDeck } from './PhoneDeck';
import { ChevronLeft } from 'lucide-react';
import * as m from 'motion/react-m';
import { steps } from '../content';
import { FeatureIcon } from './FeatureIcon';
import { kashida, kashidaParts } from '../kashida';
import { useLang } from '../i18n';

export function Steps() {
  const { t } = useLang();
  return (
    <section className="py-14 sm:py-24">
      <div className="page-wrap">
        <div className="text-center mb-8 sm:mb-14">
          <h2 className="section-title">{kashida(t({ ar: 'إزاي المنصة بتشتغل؟', en: 'How does it work?' }))}</h2>
          <p>{kashidaParts(t({ ar: 'رحلة الطلب في 4 خطوات، وكلها قدامك في لوحة التحكم', en: 'The journey of an order in 4 steps, all in your dashboard' }))}</p>
        </div>
        <ol className="phone-row sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {steps.map((step, idx) => (
            <m.li
              key={step.title.ar}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: idx * 0.08 }}
              className="relative p-5 sm:p-7 text-center bg-white border border-[#C8C8C8]"
            >
              {/* The step number, so the order of the journey reads at once (owner, 2026-12-13). */}
              <span className="absolute top-3 start-3 w-8 h-8 flex items-center justify-center bg-brand text-sm">{idx + 1}</span>
              <span className="mx-auto mb-5 w-14 h-14 flex items-center justify-center bg-brand/15 border border-brand/40">
                <FeatureIcon feature={step} className="w-7 h-7 text-[#4ADE80]" />
              </span>
              <h3 className="text-xl mb-3 text-[#333333]">{kashida(t(step.title))}</h3>
              <p className="mx-auto max-w-xs text-balance text-[#555555] leading-relaxed">{kashida(t(step.description))}</p>
              {/* An arrow in the gap to the next step. */}
              {idx < steps.length - 1 && <ChevronLeft className="hidden lg:block absolute top-1/2 -end-6 w-6 h-6 -translate-y-1/2 text-brand ltr:rotate-180" aria-hidden />}
            </m.li>
          ))}
        </ol>
        <PhoneDeck />
      </div>
    </section>
  );
}
