import React, { useState } from 'react';
import { SettingsCard } from '@/components/settings/SettingsCard';
import { Collapse } from '@/components/ui/collapse';
import { Field, FormActions, inputCls, scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { ApiError, errorMessage } from '@/lib/api/client';
import { changeEmail, changePassword, resetWithCode, sendResetCode } from '@/lib/api/profile-api';
import { logOut } from '@/lib/api/session';
import { notify } from '@/lib/notify';
import { cn } from 'cn';

const EMPTY = { email: '', emailPassword: '', currentPassword: '', newPassword: '', confirm: '', code: '' };
const EMAIL_RE = /^\S+@\S+\.\S+$/;

/**
 * Changing the sign-in email (with the current password) and the password (with the current
 * password, or a code emailed through «نسيت كلمة المرور») (owner, 2026-12-03). One floating save.
 */
export const AccountChangeCards: React.FC<{ email: string; onEmailChanged: (email: string) => void }> = ({ email, onEmailChanged }) => {
  const [f, setF] = useState(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [byCode, setByCode] = useState(false);
  const [sending, setSending] = useState(false);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setF((d) => ({ ...d, [k]: e.target.value }));
  const wantsEmail = f.email.trim() !== '';
  const wantsPassword = f.newPassword !== '' || f.confirm !== '';
  const dirty = Object.values(f).some((v) => v !== '');

  const sendCode = async () => {
    if (sending) return;
    setSending(true);
    try {
      const r = await sendResetCode(email);
      setByCode(true);
      notify.success('تم إرسال الكود', { description: r.message });
    } catch (e) {
      notify.error('تعذّر إرسال الكود', { description: errorMessage(e) });
    } finally {
      setSending(false);
    }
  };

  const save = async () => {
    const e: FieldErrors = {};
    if (wantsEmail) {
      if (!EMAIL_RE.test(f.email.trim())) e.email = 'اكتب بريدًا إلكترونيًا صحيحًا.';
      if (!f.emailPassword) e.emailPassword = 'اكتب كلمة المرور الحالية لتأكيد التغيير.';
    }
    if (wantsPassword) {
      if (byCode && !/^\d{6}$/.test(f.code.trim())) e.code = 'اكتب الكود المكوّن من 6 أرقام.';
      if (!byCode && !f.currentPassword) e.currentPassword = 'اكتب كلمة المرور الحالية.';
      if (f.newPassword.length < 8) e.newPassword = 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
      if (f.confirm !== f.newPassword) e.confirm = 'كلمتا المرور غير متطابقتين.';
    }
    setErrors(e);
    if (Object.keys(e).length) return scrollToFirstError();
    if (saving) return;
    setSaving(true);
    const failed: FieldErrors = {};
    try {
      if (wantsEmail) {
        try {
          const r = await changeEmail(f.emailPassword, f.email.trim());
          onEmailChanged(r.email);
          setF((d) => ({ ...d, email: '', emailPassword: '' }));
          notify.success('تم تغيير البريد الإلكتروني');
        } catch (err) {
          const fields = err instanceof ApiError ? err.fields : {};
          if (fields.currentPassword) fields.emailPassword = fields.currentPassword;
          Object.assign(failed, { email: fields.email, emailPassword: fields.emailPassword });
          if (!fields.email && !fields.emailPassword) notify.error('تعذّر تغيير البريد الإلكتروني', { description: errorMessage(err) });
        }
      }
      if (wantsPassword) {
        try {
          if (byCode) await resetWithCode(email, f.code.trim(), f.newPassword);
          else await changePassword(f.currentPassword, f.newPassword);
          setF((d) => ({ ...d, currentPassword: '', newPassword: '', confirm: '', code: '' }));
          setByCode(false);
          // A new password ends every session, this one too (owner, 2026-12-03): sign in again with it.
          await logOut('تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.');
          return;
        } catch (err) {
          const fields = err instanceof ApiError ? err.fields : {};
          Object.assign(failed, { currentPassword: fields.currentPassword, newPassword: fields.newPassword ?? fields.password, code: fields.code });
          if (!fields.currentPassword && !fields.newPassword && !fields.password && !fields.code) notify.error('تعذّر تغيير كلمة المرور', { description: errorMessage(err) });
        }
      }
    } finally {
      setSaving(false);
    }
    const shown = Object.fromEntries(Object.entries(failed).filter(([, v]) => v)) as FieldErrors;
    setErrors(shown);
    if (Object.keys(shown).length) scrollToFirstError();
  };

  const pw = (k: keyof typeof EMPTY, auto: string) => <input type="password" dir="ltr" autoComplete={auto} value={f[k]} onChange={set(k)} className={cn(inputCls, 'max-w-sm')} />;

  return (
    <>
      <SettingsCard title="تغيير البريد الإلكتروني" hint="البريد المستخدم في تسجيل الدخول. يلزم إدخال كلمة المرور الحالية لتأكيد التغيير.">
        <Field label="البريد الإلكتروني الجديد" error={errors.email}>
          <input type="email" dir="ltr" autoComplete="email" value={f.email} onChange={set('email')} className={cn(inputCls, 'max-w-sm')} />
        </Field>
        <Collapse open={wantsEmail}>
          <Field label="كلمة المرور الحالية" error={errors.emailPassword}>
            {pw('emailPassword', 'current-password')}
          </Field>
        </Collapse>
      </SettingsCard>

      <SettingsCard title="تغيير كلمة المرور" hint="كلمة المرور الجديدة 8 أحرف على الأقل.">
        {byCode ? (
          <Field label="كود الاستعادة" hint={`تم إرسال كود من 6 أرقام إلى ${email}.`} error={errors.code}>
            <input inputMode="numeric" dir="ltr" autoComplete="one-time-code" value={f.code} onChange={set('code')} className={cn(inputCls, 'max-w-sm')} />
          </Field>
        ) : (
          <Field label="كلمة المرور الحالية" error={errors.currentPassword}>
            {pw('currentPassword', 'current-password')}
          </Field>
        )}
        <button
          type="button"
          onClick={() => (byCode ? setByCode(false) : void sendCode())}
          disabled={sending}
          className="motion-micro self-start text-xs text-[#0F9D58] hover:text-[#0B5E3B] cursor-pointer disabled:opacity-60"
        >
          {byCode ? 'استخدام كلمة المرور الحالية' : sending ? 'جارٍ إرسال الكود...' : 'نسيت كلمة المرور؟ إرسال كود إلى البريد الإلكتروني'}
        </button>
        <Field label="كلمة المرور الجديدة" error={errors.newPassword}>
          {pw('newPassword', 'new-password')}
        </Field>
        <Field label="تأكيد كلمة المرور الجديدة" error={errors.confirm}>
          {pw('confirm', 'new-password')}
        </Field>
      </SettingsCard>

      <FormActions
        saveLabel="حفظ التغييرات"
        onSave={() => void save()}
        cancelLabel="تراجع عن التغييرات"
        onCancel={() => {
          setF(EMPTY);
          setErrors({});
          setByCode(false);
        }}
        disabled={!dirty}
        saving={saving}
      />
    </>
  );
};
