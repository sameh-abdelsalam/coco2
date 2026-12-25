import { countWords } from '@/lib/count-words';
import { isoDay } from '@/lib/order-dates';
import { Card } from '@/components/ui/card';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, CalendarDays, Megaphone, RefreshCw, Ticket, X } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { FloatingRangeCalendar, sideLabel } from '@/components/ui/floating-range-calendar';
import { discountsStore, generateDiscountCode, saveDiscount, type DiscountType } from '@/lib/discounts-store';
import { Field, FormActions, scrollToFirstError, type FieldErrors, RecordNotFound, UnitInput, inputCls } from '@/components/common/form';
import { notify } from '@/lib/notify';

const toIso = (d?: Date) => (d ? isoDay(d) : undefined);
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
  const [showInStore, setShowInStore] = useState(existing?.showInStore ?? false);
  const [period, setPeriod] = useState<DateRange | undefined>(
    existing?.startsAt || existing?.endsAt ? { from: fromIso(existing.startsAt), to: fromIso(existing.endsAt) } : undefined,
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  // A second tap while the first save is on its way would add the code twice.
  const [saving, setSaving] = useState(false);

  if (editId && !existing) {
    return <RecordNotFound message="كود الخصم هذا غير موجود. ربما حُذف." backLabel="العودة إلى أكواد الخصم" onBack={() => navigate('/discounts')} />;
  }

  const handleSave = async () => {
    if (saving) return;
    const list: FieldErrors = {};
    const c = code.trim();
    const v = Number(value);
    if (!/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(c)) list.code ??= 'الكود يجب أن يكون حروفًا إنجليزية وأرقامًا فقط بدون مسافات.';
    if (discountsStore.getAll().some((d) => d.code === c && d.id !== editId)) list.code ??= 'يوجد كود خصم بنفس الاسم.';
    if (!(v > 0)) list.value ??= type === 'percent' ? 'اكتب نسبة الخصم.' : 'اكتب مبلغ الخصم.';
    if (type === 'percent' && v > 100) list.value ??= 'نسبة الخصم لا تزيد على 100%.';
    if (maxUses !== '' && !(Number(maxUses) >= 1)) list.maxUses ??= 'أقصى عدد استخدامات مرة واحدة على الأقل، أو اتركه فارغًا ليعمل الكود بلا حد.';
    if (maxUses !== '' && existing && Number(maxUses) < existing.used)
      list.maxUses ??= `استُخدم الكود ${countWords(existing.used, 'time', true)}، فلا يمكن أن يقل الحد الأقصى عن ذلك.`;
    if (minSubtotal !== '' && !(Number(minSubtotal) >= 0)) list.minSubtotal ??= 'الحد الأدنى لقيمة الطلب لا يكون أقل من صفر.';
    setErrors(list);
    if (Object.keys(list).length) {
      scrollToFirstError();
      return;
    }
    const data = {
      code: c,
      type,
      value: v,
      minSubtotal: minSubtotal === '' ? undefined : Number(minSubtotal),
      maxUses: maxUses === '' ? undefined : Number(maxUses),
      active,
      showInStore,
      startsAt: toIso(period?.from),
      endsAt: toIso(period?.to),
    };
    setSaving(true);
    const error = await saveDiscount(existing?.id, data);
    setSaving(false);
    if (error) return void notify.error('تعذّر حفظ كود الخصم', { description: error });
    notify.success(existing ? 'تم حفظ كود الخصم' : 'تمت إضافة كود الخصم', { description: data.code });
    navigate('/discounts');
  };

  return (
    <div className="space-y-3 pb-8">
      <Card icon={Ticket} title="الكود وقيمة الخصم" description="يكتب العميل الكود في صفحة إتمام الطلب، ويُخصم من سعر المنتجات.">
        <Field error={errors.code} label="الكود" hint="حروف إنجليزية وأرقام بدون مسافات.">
          <div className="flex gap-2 max-w-md">
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ''))} dir="ltr" className={cn(inputCls, 'text-right font-mono')} />
            <button
              type="button"
              onClick={() => setCode(generateDiscountCode())}
              className="motion-micro motion-press shrink-0 inline-flex items-center gap-1.5 px-3 rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-xs font-bold text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              كود جديد
            </button>
          </div>
        </Field>

        <div className="space-y-2">
          <span className="text-xs font-bold text-[var(--c-text-2)]">نوع الخصم</span>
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
                  type === t.id
                    ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-transparent'
                    : 'bg-[var(--c-surface)] text-[var(--c-text)] border-[var(--c-line)] hover:bg-[var(--c-brand-soft)]',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field error={errors.value} label={type === 'percent' ? 'النسبة' : 'المبلغ'}>
            <UnitInput value={value} onChange={setValue} unit={type === 'percent' ? '%' : 'ج.م'} />
          </Field>
          <Field error={errors.minSubtotal} label="أقل قيمة للمنتجات (اختياري)" hint="لا يعمل الكود إذا كان مجموع المنتجات أقل منها.">
            <UnitInput value={minSubtotal} onChange={setMinSubtotal} unit="ج.م" />
          </Field>
          <Field error={errors.maxUses} label="أقصى عدد استخدامات (اختياري)" hint="اتركه فارغًا ليعمل الكود بلا حد.">
            <UnitInput value={maxUses} onChange={setMaxUses} unit="مرة" integer />
          </Field>
        </div>
      </Card>

      <Card icon={CalendarClock} title="التفعيل والمدة" description="أوقف الكود في أي وقت، أو حدد فترة يعمل فيها فقط.">
        <Switch
          checked={active}
          onChange={setActive}
          label={active ? 'الكود يعمل' : 'الكود موقوف'}
          description={active ? 'يستطيع العملاء استخدام الكود الآن (داخل المدة إن حددتها).' : 'لن يقبل المتجر هذا الكود حتى تشغّله.'}
          className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
        />
        <Field label="مدة الكود (اختياري)" hint="يبدأ من اليوم الأول وينتهي في آخر يوم. اتركها فارغة ليعمل الكود دائمًا.">
          <div className="flex items-center gap-2">
            <FloatingRangeCalendar value={period} onApply={setPeriod} pattern="dd/MM/yyyy" allowFuture>
              {(side, day) => (
                <button
                  type="button"
                  className="motion-micro h-10 px-3 rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-sm text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] inline-flex items-center gap-2 cursor-pointer"
                >
                  <CalendarDays className="w-4 h-4 text-[var(--c-brand)]" />
                  {sideLabel(side, day)}
                </button>
              )}
            </FloatingRangeCalendar>
            {(period?.from || period?.to) && (
              <button
                type="button"
                onClick={() => setPeriod(undefined)}
                aria-label="إلغاء المدة"
                className="motion-micro w-10 h-10 rounded-icon border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-[var(--c-text-2)] hover:bg-[var(--c-brand-soft)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </Field>
      </Card>

      <Card icon={Megaphone} title="الظهور في المتجر" description="اعرض الكود للزوار كعرض في تصميم المتجر، أو اتركه خاصًا بمن يعرفه.">
        <Switch
          checked={showInStore}
          onChange={setShowInStore}
          label={showInStore ? 'الكود ظاهر في المتجر' : 'الكود خاص'}
          description={showInStore ? 'يستطيع تصميم المتجر عرض الكود وقيمته وشروطه للزوار ما دام نشطًا.' : 'لا يظهر الكود في المتجر، ويستخدمه فقط من يعرفه.'}
          className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
        />
      </Card>

      <FormActions saveLabel={existing ? 'حفظ التعديلات' : 'حفظ الكود'} saving={saving} onSave={() => void handleSave()} onCancel={() => navigate('/discounts')} />
    </div>
  );
};
