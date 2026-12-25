import { countWords } from '@/lib/count-words';
import { cn } from 'cn';
import { Field, FieldError, inputCls } from '@/components/common/form';
import { RETURN_TYPES } from '@/lib/returns-store';
import type { ReturnWizard } from './use-return-wizard';

const choiceCls = (on: boolean) =>
  cn(
    'motion-micro motion-press w-full text-right p-3 rounded-container border cursor-pointer',
    on
      ? 'bg-[var(--c-brand-soft)] border-[var(--c-brand)] text-[var(--c-text)]'
      : 'bg-[var(--c-surface)] border-[var(--c-line)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)]',
  );

const FAULT = [
  { id: 'customer', label: 'العميل', hint: 'غيّر رأيه أو اختار مقاسًا غير مناسب.' },
  { id: 'store', label: 'المتجر', hint: 'قطعة بها عيب أو قطعة خاطئة. لا يدفع العميل الشحن.' },
] as const;

/** Step 2: what happened (refusal, return, exchange), who is responsible, and why. */
export function WizardTypeStep({ w }: { w: ReturnWizard }) {
  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="نوع الحالة" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {RETURN_TYPES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={w.type === t.id} onClick={() => w.changeType(t.id)} className={choiceCls(w.type === t.id)}>
            <span className="block text-sm font-bold">{t.label}</span>
            <span className="block text-[11px] text-[var(--c-text-2)] mt-1">{t.hint}</span>
          </button>
        ))}
      </div>
      <FieldError message={w.errors.type} />
      {w.lateReturn && (
        <p className="rounded-container bg-amber-50 text-amber-800 p-3 text-xs">
          وصل الطلب للعميل منذ {countWords(w.lateReturn.days, 'day', true)}، ومدة المرتجع في الإعدادات {countWords(w.lateReturn.limit, 'day')}. يمكنك التسجيل إذا وافقت على
          الاستثناء.
        </p>
      )}

      {w.type !== 'refusal' && (
        <div className="space-y-2">
          <span className="block text-xs font-bold text-[var(--c-text-2)]">على من المسؤولية؟</span>
          <div role="radiogroup" aria-label="المسؤولية" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {FAULT.map((f) => (
              <button key={f.id} type="button" role="radio" aria-checked={w.faultBy === f.id} onClick={() => w.setFaultBy(f.id)} className={choiceCls(w.faultBy === f.id)}>
                <span className="block text-sm font-bold">{f.label}</span>
                <span className="block text-[11px] text-[var(--c-text-2)] mt-1">{f.hint}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <Field label="السبب (اختياري)">
        <input value={w.reason} onChange={(e) => w.setReason(e.target.value)} placeholder="مثل: المقاس غير مناسب" className={inputCls} />
      </Field>
    </div>
  );
}
