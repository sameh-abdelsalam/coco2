import { useState } from 'react';
import { Field, inputCls, integerDigits, reshowFieldErrors, type FieldErrors } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';

/**
 * Forgot password (owner's review F-18): the email gets a 6-digit code (POST /auth/password/start),
 * then the code and the new password are sent together (POST /auth/password/reset).
 */
export function ResetPasswordForm({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  const fail = (title: string, err: unknown) => {
    const message = errorMessage(err);
    setErrors(err instanceof ApiError ? err.fields : {});
    reshowFieldErrors();
    notify.error(title, { description: message });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (!sent) {
        const res = await api<{ message: string }>('POST', '/auth/password/start', { email: email.trim() });
        setSent(true);
        setErrors({});
        notify.success('تم طلب كود الاستعادة', { description: res.message });
      } else {
        const res = await api<{ message: string }>('POST', '/auth/password/reset', { email: email.trim(), code: code.trim(), password });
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
    <form onSubmit={submit} noValidate className="motion-enter w-full max-w-sm bg-white border border-[#D4D4D4] rounded-surface shadow-xs p-6 space-y-4">
      <div className="text-center space-y-1">
        <h1 className="text-xl text-[#000000]">استعادة كلمة المرور</h1>
        <p className="text-xs text-[#000000]">{sent ? 'اكتب الكود الذي وصل إلى بريدك وكلمة المرور الجديدة.' : 'اكتب بريد حسابك ليصلك كود الاستعادة.'}</p>
      </div>
      <Field label="البريد الإلكتروني" error={errors.email}>
        <input type="email" dir="ltr" autoComplete="username" value={email} disabled={sent} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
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
            <input type="password" dir="ltr" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
          </Field>
        </>
      )}
      <button
        type="submit"
        disabled={busy}
        className="motion-micro motion-press w-full h-10 flex items-center justify-center gap-2 bg-[#1DB954] text-[#000000] hover:bg-[#1ED760] disabled:opacity-70 text-sm rounded-control cursor-pointer"
      >
        {busy ? <DotsSpinner /> : sent ? 'تغيير كلمة المرور' : 'إرسال الكود'}
      </button>
      <p className="text-center text-xs">
        <button type="button" onClick={onDone} className="motion-micro text-xs text-[#000000] hover:text-[#000000] cursor-pointer">
          العودة لتسجيل الدخول
        </button>
      </p>
    </form>
  );
}
