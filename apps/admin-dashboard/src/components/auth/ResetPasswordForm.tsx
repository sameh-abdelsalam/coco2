import { useEffect, useState } from 'react';
import { Field, PasswordInput, inputCls, integerDigits, reshowFieldErrors, type FieldErrors } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';
import { PHONE_ERROR, isEgyptMobile, normalizePhone } from '@/lib/phone';

/**
 * Forgot password (owner's review F-18): the mobile number gets a 6-digit code on WhatsApp (POST /auth/password/start),
 * then the code and the new password are sent together (POST /auth/password/reset).
 */
export function ResetPasswordForm({ onDone }: { onDone: () => void }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  const fail = (title: string, err: unknown) => {
    const message = errorMessage(err);
    setErrors(err instanceof ApiError ? err.fields : {});
    reshowFieldErrors();
    notify.error(title, { description: message });
  };

  const sendCode = async () => {
    const res = await api<{ message: string }>('POST', '/auth/password/start', { phone: normalizePhone(phone) });
    setSent(true);
    setCode('');
    setErrors({});
    setWait(60);
    notify.success('تم طلب كود الاستعادة', { description: res.message });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!isEgyptMobile(normalizePhone(phone))) {
      setErrors({ phone: PHONE_ERROR });
      reshowFieldErrors();
      return;
    }
    if (sent && password.length < 8) {
      setErrors({ password: 'كلمة المرور 8 أحرف على الأقل.' });
      reshowFieldErrors();
      return;
    }
    setBusy(true);
    try {
      if (!sent) {
        await sendCode();
      } else {
        const res = await api<{ message: string }>('POST', '/auth/password/reset', { phone: normalizePhone(phone), code: code.trim(), password });
        notify.success('تم تغيير كلمة المرور', { description: res.message });
        onDone();
      }
    } catch (err) {
      fail(sent ? 'تعذّر تغيير كلمة المرور' : 'تعذّر إرسال الكود', err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="motion-enter w-full max-w-sm bg-[var(--c-surface)] border border-[var(--c-line)] rounded-surface shadow-xs p-6 space-y-4">
      <div className="text-center space-y-1">
        <h1 className="text-xl text-[var(--c-text)]">استعادة كلمة المرور</h1>
        <p className="text-xs text-[var(--c-text-2)]">{sent ? 'اكتب الكود الذي وصل وكلمة المرور الجديدة.' : 'اكتب رقم موبايل حسابك ليصلك كود الاستعادة.'}</p>
      </div>
      <Field label="رقم الموبايل" error={errors.phone}>
        <input type="tel" inputMode="numeric" dir="ltr" autoComplete="username" value={phone} disabled={sent} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
      </Field>
      {sent && (
        <>
          <Field label="كود الاستعادة" error={errors.code}>
            <input
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(integerDigits(e.target.value).slice(0, 6))}
              className={inputCls}
            />
          </Field>
          <Field label="كلمة المرور الجديدة" hint="8 أحرف على الأقل." error={errors.password}>
            <PasswordInput autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        </>
      )}
      <button
        type="submit"
        disabled={busy}
        className="motion-micro motion-press w-full h-10 flex items-center justify-center gap-2 bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] disabled:opacity-70 text-sm rounded-control cursor-pointer"
      >
        {busy ? <DotsSpinner /> : sent ? 'تغيير كلمة المرور' : 'إرسال الكود'}
      </button>
      {sent && (
        <p className="flex items-center justify-center gap-4 text-center text-xs">
          <button
            type="button"
            disabled={busy || wait > 0}
            onClick={() => {
              setBusy(true);
              void sendCode()
                .catch((err) => fail('تعذّر إرسال الكود', err))
                .finally(() => setBusy(false));
            }}
            className="motion-micro text-xs font-bold text-[var(--c-brand)] hover:text-[var(--c-brand)] disabled:text-[var(--c-muted)] cursor-pointer"
          >
            {wait > 0 ? `إعادة إرسال الكود بعد ${wait} ثانية` : 'إعادة إرسال الكود'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => (setSent(false), setCode(''), setErrors({}))}
            className="motion-micro text-xs font-bold text-[var(--c-brand)] hover:text-[var(--c-brand)] disabled:text-[var(--c-muted)] cursor-pointer"
          >
            تغيير رقم الموبايل
          </button>
        </p>
      )}
      <p className="text-center text-xs">
        <button type="button" onClick={onDone} className="motion-micro text-xs text-[var(--c-brand)] hover:text-[var(--c-brand)] cursor-pointer">
          العودة لتسجيل الدخول
        </button>
      </p>
    </form>
  );
}
