import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, RefreshCw, X } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { FloatingRangeCalendar, formatDateRange } from '@/components/ui/floating-range-calendar';
import { discountsStore, generateDiscountCode, type DiscountType } from '@/lib/discounts-store';

const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844]';

const Step: React.FC<{ n: number; title: string; hint: string; children: React.ReactNode }> = ({ n, title, hint, children }) => (
  <section className="motion-enter relative bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4">
    <header className="flex items-start gap-3">
      <span className="w-8 h-8 shrink-0 rounded-icon bg-[#00A844] text-white text-sm font-bold flex items-center justify-center">{n}</span>
      <div>
        <h2 className="text-sm sm:text-base font-bold text-[#17212F]">{title}</h2>
        <p className="text-xs text-[#526174] mt-0.5">{hint}</p>
      </div>
    </header>
    {children}
  </section>
);

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode; className?: string }> = ({ label, hint, children, className }) => (
  <label className={cn('flex flex-col gap-1.5', className)}>
    <span className="text-xs font-bold text-[#526174]">{label}</span>
    {children}
    {hint && <span className="text-[11px] text-[#68778A]">{hint}</span>}
  </label>
);

const UnitInput: React.FC<{ value: string; onChange: (v: string) => void; unit: string; integer?: boolean }> = ({ value, onChange, unit, integer }) => (
  <div className="relative">
    <input
      value={value}
      onChange={(e) => onChange(integer ? e.target.value.replace(/\D/g, '') : e.target.value.replace(/[^\d.]/g, ''))}
      inputMode={integer ? 'numeric' : 'decimal'}
      placeholder="0"
      className={cn(inputCls, 'pl-12')}
    />
    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#526174]">{unit}</span>
  </div>
);

const toIso = (d?: Date) => (d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) : undefined);
const fromIso = (s?: string) => (s ? new Date(`${s}T00:00:00`) : undefined);

/** Add a discount code, or edit one when `editId` is given. */
export const CreateDiscountPage: React.FC<{ editId?: string }> = ({ editId }) => {
  const navigate = useNavigate();
  const existing = editId ? discountsStore.get(editId) : undefined;

  const [code, setCode] = useState(() => existing?.code ?? generateDiscountCode());
  const [type, setType] = useState<DiscountType>(existing?.type ?? 'percent');
  const [value, setValue] = useState(existing ? String(existing.value) : '');
  const [minSubtotal, setMinSubtotal] = useState(existing?.minSubtotal?.toString() ?? '');
  const [maxUses, setMaxUses] = useState(existing?.maxUses?.toString() ?? '');
  const [active, setActive] = useState(existing?.active ?? true);
  const [period, setPeriod] = useState<DateRange | undefined>(
    existing?.startsAt || existing?.endsAt ? { from: fromIso(existing.startsAt ?? existing.endsAt), to: fromIso(existing.endsAt ?? existing.startsAt) } : undefined,
  );
  const [errors, setErrors] = useState<string[]>([]);

  if (editId && !existing) {
    return (
      <div className="bg-white rounded-surface border border-[#C5CED9] p-8 text-center space-y-3">
        <p className="text-sm font-bold text-[#17212F]">كود الخصم هذا غير موجود. ربما حُذف.</p>
        <button type="button" onClick={() => navigate('/discounts')} className="px-4 py-2 bg-[#00A844] text-white font-bold rounded-control text-xs cursor-pointer">
          العودة إلى أكواد الخصم
        </button>
      </div>
    );
  }

  const handleSave = () => {
    const list: string[] = [];
    const c = code.trim();
    const v = Number(value);
    if (!/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(c)) list.push('الكود يجب أن يكون حروفًا إنجليزية وأرقامًا فقط بدون مسافات.');
    if (discountsStore.getAll().some((d) => d.code === c && d.id !== editId)) list.push('يوجد كود خصم بنفس الاسم.');
    if (!(v > 0)) list.push(type === 'percent' ? 'اكتب نسبة الخصم.' : 'اكتب مبلغ الخصم.');
    if (type === 'percent' && v > 100) list.push('نسبة الخصم لا تزيد على 100%.');
    if (maxUses !== '' && existing && Number(maxUses) < existing.used) list.push(`استُخدم الكود ${existing.used} مرة، فلا يمكن أن يقل الحد الأقصى عن ذلك.`);
    setErrors(list);
    if (list.length) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const data = {
      code: c,
      type,
      value: v,
      minSubtotal: minSubtotal === '' ? undefined : Number(minSubtotal),
      maxUses: maxUses === '' ? undefined : Number(maxUses),
      active,
      startsAt: toIso(period?.from),
      endsAt: toIso(period?.to ?? period?.from),
    };
    if (existing) discountsStore.update(existing.id, data);
    else discountsStore.add({ id: `d_${Date.now()}`, used: 0, ...data });
    navigate('/discounts');
  };

  return (
    <div className="space-y-3 pb-8">
      {errors.length > 0 && (
        <div role="alert" className="motion-enter rounded-container border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 space-y-1">
          <p className="font-bold">أكمل البيانات التالية قبل الحفظ:</p>
          <ul className="list-disc pr-5 space-y-0.5">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <Step n={1} title="الكود وقيمة الخصم" hint="يكتب العميل الكود في صفحة إتمام الطلب، ويُخصم من سعر المنتجات.">
        <Field label="الكود" hint="حروف إنجليزية وأرقام بدون مسافات.">
          <div className="flex gap-2 max-w-md">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
              dir="ltr"
              className={cn(inputCls, 'text-right font-mono')}
            />
            <button
              type="button"
              onClick={() => setCode(generateDiscountCode())}
              className="motion-micro motion-press shrink-0 inline-flex items-center gap-1.5 px-3 rounded-control border border-[#C5CED9] bg-white text-xs font-bold text-[#17212F] hover:bg-[#F1F4F7] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              كود جديد
            </button>
          </div>
        </Field>

        <div className="space-y-2">
          <span className="text-xs font-bold text-[#526174]">نوع الخصم</span>
          <div role="radiogroup" aria-label="نوع الخصم" className="flex flex-wrap gap-1.5">
            {[
              { id: 'percent' as const, label: 'نسبة مئوية' },
              { id: 'fixed' as const, label: 'مبلغ ثابت' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={type === t.id}
                onClick={() => setType(t.id)}
                className={cn(
                  'motion-micro motion-press px-3 py-2 rounded-control text-xs font-bold border cursor-pointer',
                  type === t.id ? 'bg-[#00A844] text-white border-transparent' : 'bg-white text-[#17212F] border-[#C5CED9] hover:bg-[#F1F4F7]',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label={type === 'percent' ? 'النسبة' : 'المبلغ'}>
            <UnitInput value={value} onChange={setValue} unit={type === 'percent' ? '%' : 'ج.م'} />
          </Field>
          <Field label="أقل قيمة للمنتجات (اختياري)" hint="لا يعمل الكود إذا كان مجموع المنتجات أقل منها.">
            <UnitInput value={minSubtotal} onChange={setMinSubtotal} unit="ج.م" />
          </Field>
          <Field label="أقصى عدد استخدامات (اختياري)" hint="اتركه فارغًا ليعمل الكود بلا حد.">
            <UnitInput value={maxUses} onChange={setMaxUses} unit="مرة" integer />
          </Field>
        </div>
      </Step>

      <Step n={2} title="التفعيل والمدة" hint="أوقف الكود في أي وقت، أو حدد فترة يعمل فيها فقط.">
        <Switch
          checked={active}
          onChange={setActive}
          label={active ? 'الكود يعمل' : 'الكود موقوف'}
          description={active ? 'يستطيع العملاء استخدام الكود الآن (داخل المدة إن حددتها).' : 'لن يقبل المتجر هذا الكود حتى تشغّله.'}
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />
        <Field label="مدة الكود (اختياري)" hint="يبدأ من اليوم الأول وينتهي في آخر يوم. اتركها فارغة ليعمل الكود دائمًا.">
          <div className="flex items-center gap-2">
            <FloatingRangeCalendar value={period} onApply={setPeriod} title="اختر بداية ونهاية مدة الكود" allowFuture>
              <button
                type="button"
                className="motion-micro h-10 px-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] hover:bg-[#F1F4F7] inline-flex items-center gap-2 cursor-pointer"
              >
                <CalendarDays className="w-4 h-4 text-[#00A844]" />
                {period?.from ? formatDateRange(period, 'd MMM yyyy') : 'اختر المدة'}
              </button>
            </FloatingRangeCalendar>
            {period?.from && (
              <button
                type="button"
                onClick={() => setPeriod(undefined)}
                aria-label="إلغاء المدة"
                className="motion-micro w-10 h-10 rounded-icon border border-[#C5CED9] bg-white text-[#526174] hover:bg-[#F1F4F7] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </Field>
      </Step>

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => navigate('/discounts')}
          className="motion-micro motion-press px-5 py-2.5 bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] text-sm font-bold rounded-control cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="motion-micro motion-press px-6 py-2.5 bg-[#00A844] text-white hover:bg-[#008F3A] text-sm font-bold rounded-control cursor-pointer"
        >
          {existing ? 'حفظ التعديلات' : 'حفظ الكود'}
        </button>
      </div>
    </div>
  );
};
