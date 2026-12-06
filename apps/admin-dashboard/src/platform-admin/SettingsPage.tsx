import { useEffect, useState } from 'react';
import { BadgeDollarSign } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { Field, inputCls, integerDigits } from '@/components/common/form';
import { formatMoney } from '@/lib/money';
import { notify } from '@/lib/notify';
import { platformApi, PlatformError } from './api';

/** Platform settings: the yearly subscription price every store pays. */
export function SettingsPage() {
  const [saved, setSaved] = useState<number | null>(null);
  const [price, setPrice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    platformApi.settings().then(
      (s) => (setSaved(s.price), setPrice(String(s.price))),
      () => setError('تعذر تحميل الإعدادات.'),
    );
  }, []);

  const save = async () => {
    const n = Number(price);
    if (!(n >= 1 && n <= 1_000_000)) return setError('اكتب سعرًا من 1 إلى 1000000 ج.م.');
    setError('');
    setBusy(true);
    try {
      const s = await platformApi.saveSettings(n);
      setSaved(s.price);
      notify.success('تم حفظ السعر', { description: `الاشتراك السنوي الآن ${formatMoney(s.price)}.` });
    } catch (e) {
      setError(e instanceof PlatformError ? (e.fields.price ?? e.message) : 'تعذر الحفظ.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card icon={BadgeDollarSign} title="سعر الاشتراك السنوي" description="المبلغ الذي يدفعه كل متجر عن سنة كاملة. يسري على الدفعات الجديدة فقط.">
      {saved === null && !error ? (
        <div className="flex justify-center py-6">
          <DotsSpinner className="text-[#0F9D58]" />
        </div>
      ) : (
        <div className="space-y-4">
          <Field label="السعر بالجنيه المصري" hint={saved !== null ? `السعر الحالي ${formatMoney(saved)}.` : undefined} error={error}>
            <input
              inputMode="numeric"
              dir="ltr"
              value={price}
              onChange={(e) => setPrice(integerDigits(e.target.value).slice(0, 7))}
              className={`${inputCls} max-w-sm tabular-nums`}
            />
          </Field>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={save}
              disabled={busy || saved === null || Number(price) === saved}
              className="motion-micro motion-press h-10 px-6 flex items-center justify-center bg-[#0F9D58] text-white hover:bg-[#0B5E3B] disabled:opacity-60 text-sm font-medium rounded-control cursor-pointer disabled:cursor-not-allowed"
            >
              {busy ? <DotsSpinner /> : 'حفظ'}
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}
