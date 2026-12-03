import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { GovernorateSelect } from '@/components/common/GovernorateSelect';
import { customersStore, findCustomerByPhone, saveCustomer } from '@/lib/customers-store';
import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { Field, FormActions, scrollToFirstError, type FieldErrors, RecordNotFound, Step, inputCls } from '@/components/common/form';
import { notify } from '@/lib/notify';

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
  const [blocked, setBlocked] = useState(existing?.blocked ?? false);
  const [blockedReason, setBlockedReason] = useState(existing?.blockedReason ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});

  if (editId && !existing) {
    return <RecordNotFound message="هذا العميل غير موجود. ربما حُذف." backLabel="العودة إلى العملاء" onBack={() => navigate('/customers')} />;
  }

  const handleSave = async () => {
    const list: FieldErrors = {};
    if (!name.trim()) list.name ??= 'اكتب اسم العميل.';
    // Only new or changed numbers are checked, so an old record with an unusual number can still be saved.
    if (phone !== existing?.phone && !isEgyptMobile(phone)) list.phone ??= PHONE_ERROR;
    if (altPhone.trim() && altPhone !== existing?.altPhone && !isEgyptMobile(altPhone)) list.altPhone ??= PHONE_ERROR;
    // Another customer with this mobile, asked from the server (the dashboard holds only the customers it has read).
    const other = !list.phone && isEgyptMobile(phone) ? await findCustomerByPhone(phone).catch(() => undefined) : undefined;
    if (other && other.id !== editId) list.phone ??= 'يوجد عميل آخر بنفس رقم الموبايل.';
    if (!governorate) list.governorate ??= 'اختر المحافظة.';
    setErrors(list);
    if (Object.keys(list).length) {
      scrollToFirstError();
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
      blocked,
      blockedReason: blocked ? blockedReason.trim() : '',
    };
    const error = await saveCustomer(existing?.id, data);
    if (error) return void notify.error('تعذّر حفظ العميل', { description: error });
    notify.success(existing ? 'تم حفظ بيانات العميل' : 'تمت إضافة العميل', { description: data.name });
    navigate('/customers');
  };

  return (
    <div className="space-y-3 pb-8">
      <Step n={1} title="بيانات التواصل" hint="الاسم وأرقام الموبايل التي تتواصل بها مع العميل.">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field error={errors.name} label="اسم العميل">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: محمد أحمد" className={inputCls} />
          </Field>
          <Field error={errors.phone} label="رقم الموبايل">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" placeholder="مثال: 01012345678" className={cn(inputCls, 'text-right')} />
          </Field>
          <Field error={errors.altPhone} label="موبايل إضافي (اختياري)">
            <input
              value={altPhone}
              onChange={(e) => setAltPhone(e.target.value)}
              inputMode="tel"
              dir="ltr"
              placeholder="مثال: 01112345678"
              className={cn(inputCls, 'text-right')}
            />
          </Field>
        </div>
        <Switch
          checked={hasWhatsApp}
          onChange={setHasWhatsApp}
          label="الرقم الأساسي عليه واتساب"
          description="يظهر زر المراسلة عبر واتساب في جدول العملاء."
          className="p-3 rounded-container bg-[#FFFFFF] border border-[#DEE0ED]"
        />
      </Step>

      <Step n={2} className="z-20" title="العنوان" hint="المحافظة والعنوان بالتفصيل لتوصيل الطلبات.">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field error={errors.governorate} label="المحافظة">
            <GovernorateSelect value={governorate} onChange={setGovernorate} />
          </Field>
          <Field label="العنوان بالتفصيل" className="sm:col-span-2">
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="المنطقة، الشارع، رقم العمارة، الدور، الشقة" className={inputCls} />
          </Field>
        </div>
      </Step>

      <Step n={3} title="ملاحظات" hint="اختياري. تظهر لك وحدك في بيانات تواصل العميل.">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          placeholder="مثل: يفضّل الاتصال بعد الخامسة مساءً"
          className={cn(inputCls, 'h-auto py-2 resize-y leading-relaxed')}
        />
      </Step>

      <Step n={4} title="حظر العميل" hint="العميل المحظور لا يستطيع الطلب من المتجر برقمه الأساسي أو الإضافي، وتظهر علامة عليه في الطلبات.">
        <Switch
          checked={blocked}
          onChange={setBlocked}
          label="حظر هذا العميل"
          description="يُرفض أي طلب جديد منه في المتجر، من أي رقم من أرقامه المسجلة."
          className="p-3 rounded-container bg-[#FFFFFF] border border-[#DEE0ED]"
        />
        {blocked && (
          <Field label="سبب الحظر (اختياري)" className="max-w-xl">
            <input value={blockedReason} onChange={(e) => setBlockedReason(e.target.value)} placeholder="مثل: رفض الاستلام أكثر من مرة" className={inputCls} />
          </Field>
        )}
      </Step>

      <FormActions saveLabel={existing ? 'حفظ التعديلات' : 'حفظ العميل'} onSave={handleSave} onCancel={() => navigate('/customers')} />
    </div>
  );
};
