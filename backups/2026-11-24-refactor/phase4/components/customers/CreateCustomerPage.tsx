import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { GovernorateSelect } from '@/components/common/GovernorateSelect';
import { customersStore } from '@/lib/customers-store';
import { normalizePhone } from '@/lib/order-catalog';

const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844]';

const Step: React.FC<{ n: number; title: string; hint: string; children: React.ReactNode; className?: string }> = ({ n, title, hint, children, className }) => (
  <section className={cn('motion-enter relative bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4', className)}>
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

const Field: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({ label, children, className }) => (
  <label className={cn('flex flex-col gap-1.5', className)}>
    <span className="text-xs font-bold text-[#526174]">{label}</span>
    {children}
  </label>
);

const isEgyptMobile = (v: string) => /^01\d{9}$/.test(normalizePhone(v));

/** Add a customer, or edit one when `editId` is given. */
export const CreateCustomerPage: React.FC<{ editId?: string }> = ({ editId }) => {
  const navigate = useNavigate();
  const existing = editId ? customersStore.get(editId) : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? '');
  const [altPhone, setAltPhone] = useState(existing?.altPhone ?? '');
  const [hasWhatsApp, setHasWhatsApp] = useState(existing?.hasWhatsApp ?? true);
  const [governorate, setGovernorate] = useState(existing?.governorate ?? '');
  const [address, setAddress] = useState(existing?.address ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [errors, setErrors] = useState<string[]>([]);

  if (editId && !existing) {
    return (
      <div className="bg-white rounded-surface border border-[#C5CED9] p-8 text-center space-y-3">
        <p className="text-sm font-bold text-[#17212F]">هذا العميل غير موجود. ربما حُذف.</p>
        <button type="button" onClick={() => navigate('/customers')} className="px-4 py-2 bg-[#00A844] text-white font-bold rounded-control text-xs cursor-pointer">
          العودة إلى العملاء
        </button>
      </div>
    );
  }

  const handleSave = () => {
    const list: string[] = [];
    if (!name.trim()) list.push('اكتب اسم العميل.');
    // Existing sample customers may have non-Egyptian numbers; only new or changed numbers are checked.
    if (phone !== existing?.phone && !isEgyptMobile(phone)) list.push('اكتب رقم موبايل صحيحًا من 11 رقمًا يبدأ بالرقم 01.');
    if (altPhone.trim() && altPhone !== existing?.altPhone && !isEgyptMobile(altPhone)) list.push('الموبايل الإضافي غير صحيح.');
    if (customersStore.getAll().some((c) => c.id !== editId && normalizePhone(c.phone) === normalizePhone(phone))) list.push('يوجد عميل آخر بنفس رقم الموبايل.');
    if (!governorate) list.push('اختر المحافظة.');
    setErrors(list);
    if (list.length) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const data = {
      name: name.trim(),
      phone: phone.trim(),
      altPhone: altPhone.trim() || undefined,
      hasWhatsApp,
      governorate,
      address: address.trim(),
      notes: notes.trim() || undefined,
    };
    if (existing) customersStore.update(existing.id, data);
    else customersStore.add({ id: `cu_${Date.now()}`, deliveredOrders: 0, refusedOrders: 0, openOrders: 0, ...data });
    navigate('/customers');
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

      <Step n={1} title="بيانات التواصل" hint="الاسم وأرقام الموبايل التي تتواصل بها مع العميل.">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="اسم العميل">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="محمد أحمد" className={inputCls} />
          </Field>
          <Field label="رقم الموبايل">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" placeholder="01012345678" className={cn(inputCls, 'text-right')} />
          </Field>
          <Field label="موبايل إضافي (اختياري)">
            <input value={altPhone} onChange={(e) => setAltPhone(e.target.value)} inputMode="tel" dir="ltr" placeholder="01112345678" className={cn(inputCls, 'text-right')} />
          </Field>
        </div>
        <Switch
          checked={hasWhatsApp}
          onChange={setHasWhatsApp}
          label="الرقم الأساسي عليه واتساب"
          description="يظهر زر المراسلة عبر واتساب في جدول العملاء."
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />
      </Step>

      <Step n={2} className="z-20" title="العنوان" hint="المحافظة والعنوان بالتفصيل لتوصيل الطلبات.">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="المحافظة">
            <GovernorateSelect value={governorate} onChange={setGovernorate} showShipping={false} />
          </Field>
          <Field label="العنوان بالتفصيل" className="sm:col-span-2">
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="المنطقة، الشارع، رقم العمارة، الدور، الشقة" className={inputCls} />
          </Field>
        </div>
      </Step>

      <Step n={3} title="ملاحظات" hint="اختياري. تظهر لك وحدك في بيانات تواصل العميل.">
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="مثل: يفضّل الاتصال بعد الخامسة مساءً" className={cn(inputCls, 'h-auto py-2 resize-y leading-relaxed')} />
      </Step>

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => navigate('/customers')}
          className="motion-micro motion-press px-5 py-2.5 bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] text-sm font-bold rounded-control cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="motion-micro motion-press px-6 py-2.5 bg-[#00A844] text-white hover:bg-[#008F3A] text-sm font-bold rounded-control cursor-pointer"
        >
          {existing ? 'حفظ التعديلات' : 'حفظ العميل'}
        </button>
      </div>
    </div>
  );
};
