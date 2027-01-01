// The calculator as a floating window (owner, 2026-12-13), at the moment the visitor is weighing the price: after 8
// seconds on the plans, or on a computer when the mouse leaves the page. Once a visit, on every visit until the
// calculator is used. It is never scrolled inside: short on phones, wide with two halves side by side on anything wider.
import { useEffect, useRef } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { LINKS } from '../content';
import { CalculatorQuestions, CalculatorResult, total, useCalculator } from './Calculator';
import { useLang } from '../i18n';

const KEY = 'calculator-popup';
const PLANS_READ = 8_000;
const EXIT_AFTER = 15_000;

const markUsed = () => {
  try {
    localStorage.setItem(KEY, 'used');
  } catch {
    // Blocked storage: the popup may offer itself again next visit.
  }
};
const done = () => {
  try {
    return localStorage.getItem(KEY) === 'used' || sessionStorage.getItem(KEY) === 'shown';
  } catch {
    return false;
  }
};

export function CalculatorPopup() {
  const { t } = useLang();
  const dialog = useRef<HTMLDialogElement>(null);
  const calc = useCalculator();

  useEffect(() => {
    const plans = document.getElementById('plans');
    const section = document.getElementById('calculator');
    if (done() || !plans || !section) return;

    const start = Date.now();
    let timer = 0;
    const open = () => {
      const box = section.getBoundingClientRect();
      if (done() || (box.bottom > 0 && box.top < window.innerHeight)) return;
      try {
        sessionStorage.setItem(KEY, 'shown');
      } catch {
        // Blocked storage never stops the popup itself.
      }
      dialog.current?.showModal();
    };
    // The plans count as being read while they cross the middle of the screen.
    const watcher = new IntersectionObserver(
      ([entry]) => {
        clearTimeout(timer);
        if (entry.isIntersecting) timer = window.setTimeout(open, PLANS_READ);
      },
      { rootMargin: '-50% 0px' },
    );
    const onLeave = (e: MouseEvent) => {
      if (e.clientY <= 0 && Date.now() - start > EXIT_AFTER) open();
    };
    watcher.observe(plans);
    section.addEventListener('input', markUsed);
    document.documentElement.addEventListener('mouseleave', onLeave);
    return () => {
      clearTimeout(timer);
      watcher.disconnect();
      section.removeEventListener('input', markUsed);
      document.documentElement.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  const close = () => dialog.current?.close();
  const row = (label: string, value: number) => (
    <div className="flex justify-between gap-3">
      <dt>{label}</dt>
      <dd className="whitespace-nowrap">{calc.egp(value)}</dd>
    </div>
  );
  return (
    <dialog
      ref={dialog}
      data-lenis-prevent
      aria-labelledby="calc-popup-title"
      onInput={markUsed}
      onClick={(e) => e.target === e.currentTarget && close()}
      className="m-auto w-[calc(100%-1.5rem)] max-w-3xl max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain bg-[#0b1a12]/80 backdrop-blur-xl text-[#333333] border border-white/10 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.8)] backdrop:bg-black/65 backdrop:backdrop-blur-md opacity-0 translate-y-6 open:opacity-100 open:translate-y-0 starting:open:opacity-0 starting:open:translate-y-6 transition-[opacity,translate,display,overlay] transition-discrete duration-300 motion-reduce:transition-none pointer-events-none open:pointer-events-auto"
    >
      <div className="p-4 lg:p-6">
        <div className="mb-2 lg:mb-5 flex items-center justify-between gap-3">
          <h2 id="calc-popup-title" className="text-lg lg:text-xl leading-snug">
            {t({ ar: 'قبل ما تختار، احسب هتوفر كام', en: 'See how much you save' })}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label={t({ ar: 'إغلاق', en: 'Close' })}
            className="w-9 h-9 shrink-0 flex items-center justify-center border border-[#C8C8C8] hover:border-brand transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="grid min-[540px]:grid-cols-2 items-center gap-3 min-[540px]:gap-6">
          <div>
            <CalculatorQuestions calc={calc} />
          </div>
          <div>
            <dl className="mb-3 space-y-1 text-sm text-[#555555]">
              {row(t({ ar: 'كل خدمة لوحدها في السنة', en: 'Separately, a year' }), total(calc.separate))}
              {row(t({ ar: 'كل ده مع كوكو أوردرز', en: 'With CoCo Orders' }), total(calc.ours))}
            </dl>
            <CalculatorResult calc={calc} />
            <a href={LINKS.signup} className="mt-3 py-3 px-4 flex items-center justify-center gap-2 bg-brand text-white hover:bg-brand-dark transition-colors">
              {t({ ar: 'ابدأ التجربة المجانية', en: 'Start the free trial' })} <ArrowLeft className="w-4 h-4 ltr:rotate-180" />
            </a>
            <p className="mt-2 text-center text-xs text-[#737373] [@media(height<500px)_and_(width<540px)]:hidden">
              {t({ ar: 'أرقام تقريبية لأول سنة، من أسعار معلنة في 2026', en: 'Approximate, first year, 2026 prices' })}
            </p>
          </div>
        </div>
      </div>
    </dialog>
  );
}
