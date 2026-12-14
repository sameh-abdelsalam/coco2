import { useEffect, useRef, useState } from 'react';
import { BadgeDollarSign } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { Field, inputCls, integerDigits } from '@/components/common/form';
import { formatMoney } from '@/lib/money';
import { notify } from '@/lib/notify';
import { platformApi, PlatformError, type PlanPrices } from './api';

const PLANS: { id: keyof PlanPrices; label: string }[] = [
  { id: '3m', label: 'باقة 3 شهور' },
  { id: '6m', label: 'باقة 6 شهور (+ شهر هدية)' },
  { id: '9m', label: 'باقة 9 شهور (+ 3 شهور هدية)' },
];

/** Platform settings: the price of each subscription plan. */
export function SettingsPage() {
  const [saved, setSaved] = useState<PlanPrices | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = (p: PlanPrices) => (setSaved(p), setPrices({ '3m': String(p['3m']), '6m': String(p['6m']), '9m': String(p['9m']) }));
  useEffect(() => {
    platformApi.settings().then(
      (s) => load(s.prices),
      () => setError('تعذر تحميل الإعدادات.'),
    );
  }, []);

  const saving = useRef(false);
  const save = async () => {
    if (saving.current) return;
    const bad: Record<string, string> = {};
    for (const { id } of PLANS) {
      const n = Number(prices[id]);
      if (!(n >= 1 && n <= 1_000_000)) bad[id] = 'اكتب سعرًا من 1 إلى 1000000 ج.م.';
    }
    setErrors(bad);
    setError('');
    if (Object.keys(bad).length) return;
    saving.current = true;
    setBusy(true);
    try {
      const s = await platformApi.saveSettings({ '3m': Number(prices['3m']), '6m': Number(prices['6m']), '9m': Number(prices['9m']) });
      load(s.prices);
      notify.success('تم حفظ الأسعار', { description: 'تسري على الدفعات الجديدة فقط.' });
    } catch (e) {
      if (e instanceof PlatformError) setErrors(e.fields);
      setError(e instanceof PlatformError ? e.message : 'تعذر الحفظ.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const same = !!saved && PLANS.every(({ id }) => Number(prices[id]) === saved[id]);

  return (
    <Card icon={BadgeDollarSign} title="أسعار الباقات" description="المبلغ الذي يدفعه المتجر عن كل باقة. يسري على الدفعات الجديدة فقط.">
      {saved === null && !error ? (
        <div className="flex justify-center py-6">
          <DotsSpinner className="text-[var(--c-brand)]" />
        </div>
      ) : (
        <div className="space-y-4">
          {PLANS.map(({ id, label }) => (
            <Field key={id} label={label} hint={saved ? `السعر الحالي ${formatMoney(saved[id])}.` : undefined} error={errors[id]}>
              <input
                inputMode="numeric"
                dir="ltr"
                value={prices[id] ?? ''}
                onChange={(e) => setPrices((p) => ({ ...p, [id]: integerDigits(e.target.value).slice(0, 7) }))}
                className={`${inputCls} max-w-sm tabular-nums`}
              />
            </Field>
          ))}
          {error && <p className="text-xs text-rose-700">{error}</p>}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={save}
              disabled={busy || saved === null || same}
              className="motion-micro motion-press h-10 px-6 flex items-center justify-center bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] disabled:opacity-60 text-sm font-medium rounded-control cursor-pointer disabled:cursor-not-allowed"
            >
              {busy ? <DotsSpinner /> : 'حفظ'}
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}
