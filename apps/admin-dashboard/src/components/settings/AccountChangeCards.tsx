import { KeyRound, Mail } from 'lucide-react';
import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Collapse } from '@/components/ui/collapse';
import { Field, FormActions, PasswordInput, inputCls, integerDigits, scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { ApiError, errorMessage } from '@/lib/api/client';
import { changeEmail, changePassword, confirmEmail, resetWithCode, sendResetCode } from '@/lib/api/profile-api';
import { logOut } from '@/lib/api/session';
import { notify } from '@/lib/notify';
import { cn } from 'cn';

const EMPTY = { email: '', emailPassword: '', emailCode: '', currentPassword: '', newPassword: '', confirm: '', code: '' };
const EMAIL_RE = /^\S+@\S+\.\S+$/;

/**
 * Changing the account email (with the current password, then a code sent to the new email) and the password (with the current
 * password, or a WhatsApp code to the sign-in mobile through «نسيت كلمة المرور») (owner, 2026-12-03).
 *
 * Two jobs, two containers, and each one saves itself from inside (owner, 2026-12-04): changing the
 * email and changing the password are different requests to the server, so one button for both
 * would have saved a container the merchant did not touch.
 */
export const AccountChangeCards: React.FC<{ phone: string; hasEmail: boolean; onEmailChanged: (email: string) => void }> = ({ phone, hasEmail, onEmailChanged }) => {
  const [f, setF] = useState(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState<'email' | 'password' | null>(null);
  const [byCode, setByCode] = useState(false);
  /** The new email its code was sent to; empty before that. */
  const [sentTo, setSentTo] = useState('');
  const [sending, setSending] = useState(false);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setF((d) => ({ ...d, [k]: e.target.value }));
  const wantsEmail = f.email.trim() !== '';
  const emailDirty = wantsEmail || f.emailPassword !== '';
  const passwordDirty = f.newPassword !== '' || f.confirm !== '' || f.currentPassword !== '' || f.code !== '';

  /** Keeps only the errors of one container, so a failed save does not mark the other one red. */
  const showOnly = (keys: (keyof typeof EMPTY)[], list: FieldErrors) => {
    setErrors((prev) => {
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return { ...next, ...Object.fromEntries(Object.entries(list).filter(([, v]) => v)) };
    });
    if (Object.keys(list).some((k) => list[k])) scrollToFirstError();
  };

  const sendCode = async () => {
    if (sending) return;
    setSending(true);
    try {
      const r = await sendResetCode(phone);
      setByCode(true);
      notify.success('تم إرسال الكود', { description: r.message });
    } catch (e) {
      notify.error('تعذّر إرسال الكود', { description: errorMessage(e) });
    } finally {
      setSending(false);
    }
  };

  const saveEmail = async () => {
    const e: FieldErrors = {};
    if (!EMAIL_RE.test(f.email.trim())) e.email = 'اكتب بريدًا إلكترونيًا صحيحًا.';
    if (!f.emailPassword) e.emailPassword = 'اكتب كلمة المرور الحالية لتأكيد التغيير.';
    if (Object.keys(e).length) return showOnly(['email', 'emailPassword'], e);
    if (busy) return;
    setBusy('email');
    try {
      const r = await changeEmail(f.emailPassword, f.email.trim());
      setSentTo(r.sentTo);
      setF((d) => ({ ...d, emailCode: '' }));
      showOnly(['email', 'emailPassword', 'emailCode'], {});
      notify.success('تم إرسال الكود', { description: r.message });
    } catch (err) {
      const fields = err instanceof ApiError ? err.fields : {};
      if (fields.currentPassword) fields.emailPassword = fields.currentPassword;
      showOnly(['email', 'emailPassword'], { email: fields.email, emailPassword: fields.emailPassword });
      if (!fields.email && !fields.emailPassword) notify.error('تعذّر تغيير البريد الإلكتروني', { description: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  };

  const resetEmail = () => {
    setSentTo('');
    setF((d) => ({ ...d, email: '', emailPassword: '', emailCode: '' }));
    showOnly(['email', 'emailPassword', 'emailCode'], {});
  };

  const finishEmail = async () => {
    if (!/^\d{6}$/.test(f.emailCode.trim())) return showOnly(['emailCode'], { emailCode: 'اكتب الكود المكوّن من 6 أرقام.' });
    if (busy) return;
    setBusy('email');
    try {
      const r = await confirmEmail(f.emailCode.trim());
      onEmailChanged(r.email);
      resetEmail();
      notify.success('تم تغيير البريد الإلكتروني');
    } catch (err) {
      const fields = err instanceof ApiError ? err.fields : {};
      const error = fields.code ?? fields.email;
      showOnly(['emailCode'], { emailCode: error });
      if (!error) notify.error('تعذّر تغيير البريد الإلكتروني', { description: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  };

  const savePassword = async () => {
    const e: FieldErrors = {};
    if (byCode && !/^\d{6}$/.test(f.code.trim())) e.code = 'اكتب الكود المكوّن من 6 أرقام.';
    if (!byCode && !f.currentPassword) e.currentPassword = 'اكتب كلمة المرور الحالية.';
    if (f.newPassword.length < 8) e.newPassword = 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
    if (f.confirm !== f.newPassword) e.confirm = 'كلمتا المرور غير متطابقتين.';
    if (Object.keys(e).length) return showOnly(['currentPassword', 'newPassword', 'confirm', 'code'], e);
    if (busy) return;
    setBusy('password');
    try {
      if (byCode) await resetWithCode(phone, f.code.trim(), f.newPassword);
      else await changePassword(f.currentPassword, f.newPassword);
      setF((d) => ({ ...d, currentPassword: '', newPassword: '', confirm: '', code: '' }));
      setByCode(false);
      // A new password ends every session, this one too (owner, 2026-12-03): sign in again with it.
      await logOut('تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.');
    } catch (err) {
      const fields = err instanceof ApiError ? err.fields : {};
      showOnly(['currentPassword', 'newPassword', 'confirm', 'code'], {
        currentPassword: fields.currentPassword,
        newPassword: fields.newPassword ?? fields.password,
        code: fields.code,
      });
      if (!fields.currentPassword && !fields.newPassword && !fields.password && !fields.code) notify.error('تعذّر تغيير كلمة المرور', { description: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  };

  const pw = (k: keyof typeof EMPTY, auto: string) => <PasswordInput autoComplete={auto} value={f[k]} onChange={set(k)} wrapperClassName="max-w-sm" />;

  return (
    <>
      <Card icon={Mail} title="تغيير البريد الإلكتروني" description="بريد التواصل والفواتير. يلزم إدخال كلمة المرور الحالية، ثم كود يصل إلى البريد الجديد.">
        {sentTo ? (
          <>
            <Field label="كود التأكيد" hint={`تم إرسال كود من 6 أرقام إلى ${sentTo}، وهو صالح لمدة 10 دقائق.`} error={errors.emailCode}>
              <input
                inputMode="numeric"
                dir="ltr"
                autoComplete="one-time-code"
                value={f.emailCode}
                onChange={(e) => setF((d) => ({ ...d, emailCode: integerDigits(e.target.value) }))}
                className={cn(inputCls, 'max-w-sm')}
              />
            </Field>
            <button
              type="button"
              onClick={() => void saveEmail()}
              disabled={busy === 'email'}
              className="motion-micro self-start text-xs text-[var(--c-brand)] cursor-pointer disabled:opacity-60"
            >
              إرسال الكود مرة أخرى
            </button>
          </>
        ) : (
          <>
            <Field label="البريد الإلكتروني الجديد" error={errors.email}>
              <input type="email" dir="ltr" autoComplete="email" value={f.email} onChange={set('email')} className={cn(inputCls, 'max-w-sm')} />
            </Field>
            <Collapse open={wantsEmail}>
              <Field label="كلمة المرور الحالية" error={errors.emailPassword}>
                {pw('emailPassword', 'current-password')}
              </Field>
            </Collapse>
          </>
        )}

        <FormActions
          key={sentTo} // another button, not a second press of the first
          saveLabel={sentTo ? 'تأكيد البريد الإلكتروني' : 'إرسال كود التأكيد'}
          onSave={() => void (sentTo ? finishEmail() : saveEmail())}
          cancelLabel="تراجع"
          onCancel={resetEmail}
          disabled={!emailDirty}
          saving={busy === 'email'}
          dirty={emailDirty}
        />
      </Card>

      <Card icon={KeyRound} title="تغيير كلمة المرور" description="كلمة المرور الجديدة 8 أحرف على الأقل.">
        {byCode ? (
          <Field label="كود الاستعادة" hint="تم إرسال كود من 6 أرقام، وهو صالح لمدة 10 دقائق." error={errors.code}>
            <input
              inputMode="numeric"
              dir="ltr"
              autoComplete="one-time-code"
              value={f.code}
              onChange={(e) => setF((d) => ({ ...d, code: integerDigits(e.target.value) }))}
              className={cn(inputCls, 'max-w-sm')}
            />
          </Field>
        ) : (
          <Field label="كلمة المرور الحالية" error={errors.currentPassword}>
            {pw('currentPassword', 'current-password')}
          </Field>
        )}
        {/* The code goes to the account's email: a team member without one asks the store owner. */}
        {!hasEmail && <p className="text-xs text-[var(--c-text-2)]">عند نسيان كلمة المرور الحالية، يغيّرها مالك المتجر من صفحة الفريق.</p>}
        {phone && hasEmail && (
          <button
            type="button"
            onClick={() => (byCode ? setByCode(false) : void sendCode())}
            disabled={sending}
            className="motion-micro self-start text-xs text-[var(--c-brand)] hover:text-[var(--c-brand)] cursor-pointer disabled:opacity-60"
          >
            {byCode ? 'استخدام كلمة المرور الحالية' : sending ? 'جارٍ إرسال الكود...' : 'نسيت كلمة المرور؟ إرسال كود'}
          </button>
        )}
        <Field label="كلمة المرور الجديدة" error={errors.newPassword}>
          {pw('newPassword', 'new-password')}
        </Field>
        <Field label="تأكيد كلمة المرور الجديدة" error={errors.confirm}>
          {pw('confirm', 'new-password')}
        </Field>

        <FormActions
          saveLabel="حفظ كلمة المرور"
          onSave={() => void savePassword()}
          cancelLabel="تراجع"
          onCancel={() => {
            setF((d) => ({ ...d, currentPassword: '', newPassword: '', confirm: '', code: '' }));
            setByCode(false);
          }}
          disabled={!passwordDirty}
          saving={busy === 'password'}
          dirty={passwordDirty}
        />
      </Card>
    </>
  );
};
