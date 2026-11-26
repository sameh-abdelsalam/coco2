import { useState } from 'react';
import { Field, inputCls, type FieldErrors } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ApiError, errorMessage } from '@/lib/api/client';
import { signIn } from '@/lib/api/session';
import { notify } from '@/lib/notify';

/**
 * Sign-in screen, shown only when the dashboard runs on the API and nobody is signed in.
 * Built from the shared form pieces so it follows the dashboard's visual system.
 */
export function SignInPage({ onSignUp }: { onSignUp: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const list: FieldErrors = {};
    if (!email.trim()) list.email = 'اكتب البريد الإلكتروني.';
    if (!password) list.password = 'اكتب كلمة المرور.';
    setErrors(list);
    if (Object.keys(list).length) return;
    setBusy(true);
    try {
      await signIn(email, password);
    } catch (err) {
      const message = errorMessage(err);
      setErrors(err instanceof ApiError && err.status === 401 ? { password: message } : {});
      notify.error('تعذّر تسجيل الدخول', { description: message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-svh bg-[#E9EDF2] flex items-center justify-center px-4 font-['flat-jooza']">
      <form onSubmit={submit} noValidate className="motion-enter w-full max-w-sm bg-white border border-[#C5CED9] rounded-surface shadow-xs p-6 space-y-4">
        <div className="text-center space-y-1">
          <h1 data-tatweel="3" className="text-xl font-extrabold">
            <span className="text-[#00A844]">كوكو</span> <span className="text-[#17212F]">أوردرز</span>
          </h1>
          <p className="text-xs text-[#526174]">سجّل الدخول لإدارة متجرك</p>
        </div>
        <Field label="البريد الإلكتروني" error={errors.email}>
          <input type="email" dir="ltr" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
        </Field>
        <Field label="كلمة المرور" error={errors.password}>
          <input type="password" dir="ltr" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
        </Field>
        <button
          type="submit"
          disabled={busy}
          className="motion-micro motion-press w-full h-10 flex items-center justify-center gap-2 bg-[#00A844] text-white hover:bg-[#008F3A] disabled:opacity-70 text-sm font-bold rounded-control cursor-pointer"
        >
          {busy ? <DotsSpinner /> : 'تسجيل الدخول'}
        </button>
        <p className="text-center text-xs text-[#526174]">
          ليس لديك حساب؟{' '}
          <button type="button" onClick={onSignUp} className="motion-micro text-xs font-bold text-[#007E33] hover:text-[#00A844] cursor-pointer">
            أنشئ متجرك
          </button>
        </p>
      </form>
    </div>
  );
}
