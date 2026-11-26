import { useCallback, useEffect, useState } from 'react';
import { Smartphone, UserPlus } from 'lucide-react';
import { SettingsCard } from '@/components/settings/SettingsCard';
import { StatusPill } from '@/components/common/StatusPill';
import { Field, FieldError, inputCls, type FieldErrors } from '@/components/common/form';
import { ConfirmDialog, RecordNo } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ApiError, errorMessage, isApiMode } from '@/lib/api/client';
import { currentUser } from '@/lib/api/session';
import { addEmployee, isPhoneOnline, loadEmployees, loadPayDevices, stopPayDevice, type Employee } from '@/lib/api/team-api';
import type { PayDevice } from '@/lib/api/pay-gateway-api';
import { notify } from '@/lib/notify';

/**
 * Settings > الفريق والأجهزة (owner, 2026-11-26): the store's employees with their numbers (EM-),
 * adding an employee, and the phones running koko Pay (DV-) with their state, where the owner
 * can stop a phone at once (a lost phone, a staff change). Works on the API only.
 */
export function TeamSettings() {
  if (!isApiMode) {
    return (
      <SettingsCard title="الفريق والأجهزة">
        <p className="text-xs text-[#526174] leading-relaxed">الموظفون وهواتف koko Pay يظهرون عند تشغيل اللوحة على الخادم.</p>
      </SettingsCard>
    );
  }
  return (
    <>
      <EmployeesCard />
      <PhonesCard />
    </>
  );
}

const isOwner = () => currentUser()?.role === 'owner';

function EmployeesCard() {
  const [list, setList] = useState<Employee[] | null>(null);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    try {
      setList(await loadEmployees());
    } catch (e) {
      notify.error('تعذّر تحميل الموظفين', { description: errorMessage(e) });
      setList([]);
    }
  }, []);

  useEffect(() => {
    if (isOwner()) void reload();
  }, [reload]);

  if (!isOwner()) {
    return (
      <SettingsCard title="الموظفون">
        <p className="text-xs text-[#526174]">إدارة الموظفين متاحة لمالك المتجر فقط.</p>
      </SettingsCard>
    );
  }

  const save = async () => {
    const e: FieldErrors = {};
    if (!form.name.trim()) e.name = 'اكتب اسم الموظف.';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) e.email = 'اكتب بريدًا إلكترونيًا صحيحًا.';
    if (form.password.length < 8) e.password = 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
    setErrors(e);
    if (Object.keys(e).length) return void notify.error('راجع بيانات الموظف');
    setSaving(true);
    try {
      const u = await addEmployee({ name: form.name.trim(), email: form.email.trim(), password: form.password });
      notify.success('تمت إضافة الموظف', { description: `${u.name} ${u.number ?? ''}` });
      setForm({ name: '', email: '', password: '' });
      await reload();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      notify.error('تعذّرت إضافة الموظف', { description: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsCard title="الموظفون" hint="كل من يدخل لوحة التحكم، برقمه في المتجر. الموظف يدخل ببريده وكلمة المرور.">
      {list === null ? (
        <div className="flex justify-center py-4">
          <DotsSpinner />
        </div>
      ) : (
        <div className="rounded-container border border-[#C5CED9] divide-y divide-[#E1E7EE] text-xs">
          {list.map((u) => (
            <div key={u.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <div data-no-tatweel>
                <span className="font-bold text-[#17212F]">{u.name}</span>
                <RecordNo number={u.number} />
              </div>
              <span data-no-tatweel dir="ltr" className="text-[#526174] truncate">
                {u.email}
              </span>
              <StatusPill ok={u.active} okText={u.role === 'owner' ? 'مالك المتجر' : 'موظف'} badText="موقوف" />
            </div>
          ))}
        </div>
      )}

      <div className="rounded-container bg-[#F1F4F7] p-3 space-y-3">
        <p className="text-xs font-bold text-[#17212F] flex items-center gap-1.5">
          <UserPlus size={14} /> إضافة موظف
        </p>
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="الاسم" error={errors.name}>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={inputCls} />
          </Field>
          <Field label="البريد الإلكتروني" error={errors.email}>
            <input value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} dir="ltr" type="email" className={inputCls} />
          </Field>
          <Field label="كلمة المرور" error={errors.password}>
            <input value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} dir="ltr" type="password" className={inputCls} />
          </Field>
        </div>
        <FieldError message={errors.form} />
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="motion-press inline-flex items-center justify-center gap-2 h-9 px-4 rounded-control bg-[#00A844] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
        >
          {saving ? <DotsSpinner /> : 'إضافة الموظف'}
        </button>
      </div>
    </SettingsCard>
  );
}

function PhonesCard() {
  const [list, setList] = useState<PayDevice[] | null>(null);
  const [stopping, setStopping] = useState<PayDevice | null>(null);

  const reload = useCallback(async () => {
    try {
      setList(await loadPayDevices());
    } catch (e) {
      notify.error('تعذّر تحميل هواتف koko Pay', { description: errorMessage(e) });
      setList([]);
    }
  }, []);

  useEffect(() => {
    void reload();
    const t = window.setInterval(() => void reload(), 30_000);
    return () => window.clearInterval(t);
  }, [reload]);

  const seen = (d: PayDevice) => (d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }) : 'لم يتصل بعد');

  return (
    <SettingsCard title="هواتف koko Pay" hint="الهواتف التي تقرأ رسائل المحفظة وتؤكد التحويلات. أوقف أي هاتف فورًا إذا فُقد أو تغيّر الموظف.">
      {list === null ? (
        <div className="flex justify-center py-4">
          <DotsSpinner />
        </div>
      ) : list.length === 0 ? (
        <p className="text-xs text-[#526174]">لا توجد هواتف مربوطة بعد. ثبّت تطبيق koko Pay على هاتف المحفظة وسجّل الدخول بحسابك.</p>
      ) : (
        <div className="rounded-container border border-[#C5CED9] divide-y divide-[#E1E7EE] text-xs">
          {list.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
              <div className="flex items-center gap-2" data-no-tatweel>
                <Smartphone size={16} className="text-[#526174]" />
                <div>
                  <span className="font-bold text-[#17212F]">{d.name || 'هاتف'}</span>
                  <RecordNo number={d.number} />
                </div>
              </div>
              <span className="text-[#526174]" data-no-tatweel>
                {d.userName} - آخر اتصال: {seen(d)}
              </span>
              {d.revoked ? (
                <StatusPill ok={false} okText="" badText="موقوف" />
              ) : (
                <div className="flex items-center gap-2">
                  <StatusPill ok={isPhoneOnline(d)} okText="متصل" badText="غير متصل" />
                  {isOwner() && (
                    <button
                      type="button"
                      onClick={() => setStopping(d)}
                      className="motion-micro h-7 px-2.5 rounded-control border border-rose-200 bg-white text-rose-600 text-[11px] font-bold cursor-pointer"
                    >
                      إيقاف
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={stopping !== null}
        destructive
        title={`إيقاف ${stopping?.name || 'الهاتف'} ${stopping?.number ?? ''}`}
        description="يتوقف هذا الهاتف فورًا عن قراءة الرسائل وتأكيد التحويلات، ويحتاج تسجيل الدخول من جديد ليعمل."
        confirmLabel="إيقاف الهاتف"
        doneMessage={false}
        onConfirm={() => {
          const d = stopping;
          setStopping(null);
          if (!d) return;
          void stopPayDevice(d.id)
            .then(() => {
              notify.success('تم إيقاف الهاتف', { description: `${d.name} ${d.number ?? ''}` });
              return reload();
            })
            .catch((e) => notify.error('تعذّر إيقاف الهاتف', { description: errorMessage(e) }));
        }}
        onCancel={() => setStopping(null)}
      />
    </SettingsCard>
  );
}
