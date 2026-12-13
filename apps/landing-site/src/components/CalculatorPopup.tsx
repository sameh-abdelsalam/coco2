// The calculator as a floating window (owner, 2026-12-13), at the moment the visitor is weighing the price: after 8
// seconds on the plans, or on a computer when the mouse leaves the page. Once a week at most, and never to a visitor
// who already used the calculator or has it on the screen.
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { CALC_NOTE, CalculatorForm, total, useCalculator } from './Calculator';
import { useLang } from '../i18n';

const SEEN_KEY = 'calculator-popup';
const WEEK = 7 * 24 * 3600_000;
const PLANS_READ = 8_000;
const EXIT_AFTER = 15_000;

export function CalculatorPopup() {
  const { t } = useLang();
  const dialog = useRef<HTMLDialogElement>(null);
  const calc = useCalculator();

  useEffect(() => {
    const plans = document.getElementById('plans');
    const section = document.getElementById('calculator');
    if (!plans || !section || Date.now() - Number(localStorage.getItem(SEEN_KEY) ?? 0) < WEEK) return;

    const stop = new AbortController();
    const start = Date.now();
    let timer = 0;
    const finish = () => {
      clearTimeout(timer);
      watcher.disconnect();
      stop.abort();
      localStorage.setItem(SEEN_KEY, String(Date.now()));
    };
    const open = () => {
      const box = section.getBoundingClientRect();
      if (box.bottom > 0 && box.top < window.innerHeight) return;
      finish();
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
    watcher.observe(plans);
    section.addEventListener('input', finish, { signal: stop.signal });
    document.documentElement.addEventListener('mouseleave', (e) => e.clientY <= 0 && Date.now() - start > EXIT_AFTER && open(), { signal: stop.signal });
    return () => {
      clearTimeout(timer);
      watcher.disconnect();
      stop.abort();
    };
  }, []);

  const close = () => dialog.current?.close();
  return (
    <dialog
      ref={dialog}
      data-lenis-prevent
      aria-labelledby="calc-popup-title"
      onClick={(e) => e.target === e.currentTarget && close()}
      className="m-auto w-[calc(100%-1.5rem)] max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain bg-[#0b1a12] text-[#333333] border border-brand/60 shadow-[0_30px_80px_-20px_rgb(15_157_88/0.6)] backdrop:bg-black/70 opacity-0 translate-y-6 open:opacity-100 open:translate-y-0 starting:open:opacity-0 starting:open:translate-y-6 transition-all transition-discrete duration-300 motion-reduce:transition-none pointer-events-none open:pointer-events-auto"
    >
      <div className="p-5 sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2 id="calc-popup-title" className="text-xl">
              {t({ ar: 'قبل ما تختار باقتك، احسب هتوفر كام', en: 'Before you choose a plan, see how much you save' })}
            </h2>
            <p className="mt-1 text-sm text-[#555555]">{t({ ar: 'حرك عدد طلباتك وشوف الفرق بنفسك', en: 'Move your orders and see the difference' })}</p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={t({ ar: 'إغلاق', en: 'Close' })}
            className="w-9 h-9 shrink-0 flex items-center justify-center border border-[#C8C8C8] hover:border-brand transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <CalculatorForm calc={calc}>
          <dl className="mt-5 space-y-2 text-sm text-[#555555]">
            <div className="flex justify-between gap-3">
              <dt>{t({ ar: 'كل خدمة لوحدها في السنة', en: 'Separate services, a year' })}</dt>
              <dd>{calc.egp(total(calc.separate))}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>{t({ ar: 'كل ده مع كوكو أوردرز', en: 'All of it with CoCo Orders' })}</dt>
              <dd>{calc.egp(total(calc.ours))}</dd>
            </div>
          </dl>
        </CalculatorForm>
        <p className="mt-4 text-center text-balance text-xs text-[#737373]">{t(CALC_NOTE)}</p>
      </div>
    </dialog>
  );
}
