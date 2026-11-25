import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { GovernorateSelect } from '@/components/common/GovernorateSelect';
import { customersStore } from '@/lib/customers-store';
import { normalizePhone } from '@/lib/order-catalog';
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
  const [errors, setErrors] = useState<FieldErrors>({});

  if (editId && !existing) {
    return (
      <RecordNotFound message="هذا العميل غير موجود. ربما حُذف." backLabel="العودة إلى العملاء" onBack={() => navigate('/customers')} />
    );
  }

  const handleSave = () => {
    const list: FieldErrors = {};
    if (!name.trim()) (list.name ??= 'اكتب اسم العميل.');
    // Existing sample customers may have non-Egyptian numbers; only new or changed numbers are checked.
    if (phone !== existing?.phone && !isEgyptMobile(phone)) (list.phone ??= PHONE_ERROR);
    if (altPhone.trim() && altPhone !== existing?.altPhone && !isEgyptMobile(altPhone)) (list.altPhone ??= PHONE_ERROR);
    if (customersStore.getAll().some((c) => c.id !== editId && normalizePhone(c.phone) === normalizePhone(phone))) (list.phone ??= 'يوجد عميل آخر بنفس رقم الموبايل.');
    if (!governorate) (list.governorate ??= 'اختر المحافظة.');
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
    };
    if (existing) customersStore.update(existing.id, data);
    else customersStore.add({ id: `cu_${Date.now()}`, deliveredOrders: 0, refusedOrders: 0, openOrders: 0, ...data });
    notify.success(existing ? 'تم حفظ بيانات العميل' : 'تمت إضافة العميل', { description: data.name });
    navigate('/customers');
  };

  return (
    <div className="space-y-3 pb-8">

      <Step n={1} title="بيانات التواصل" hint="الاسم وأرقام الموبايل التي تتواصل بها مع العميل.">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field error={errors.name} label="اسم العميل">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="محمد أحمد" className={inputCls} />
          </Field>
          <Field error={errors.phone} label="رقم الموبايل">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" placeholder="01012345678" className={cn(inputCls, 'text-right')} />
          </Field>
          <Field error={errors.altPhone} label="موبايل إضافي (اختياري)">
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
          <Field error={errors.governorate} label="المحافظة">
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

      <FormActions saveLabel={existing ? 'حفظ التعديلات' : 'حفظ العميل'} onSave={handleSave} onCancel={() => navigate('/customers')} />
    </div>
  );
};
