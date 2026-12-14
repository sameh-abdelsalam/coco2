import { useState } from 'react';
import { platformSite } from '@/lib/site';
import { Field, PasswordInput, inputCls, reshowFieldErrors, scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ApiError, errorMessage } from '@/lib/api/client';
import { signIn } from '@/lib/api/session';
import { notify } from '@/lib/notify';
import { PHONE_ERROR, isEgyptMobile, normalizePhone } from '@/lib/phone';
import { ResetPasswordForm } from '@/components/auth/ResetPasswordForm';
import { StoreClosedPage } from '@/components/layout/StoreClosedPage';
import { BrandLogo } from '@/components/common/BrandLogo';

/**
 * Sign-in screen, shown only when the dashboard runs on the API and nobody is signed in.
 * Built from the shared form pieces so it follows the dashboard's visual system.
 */
export function SignInPage({ onSignUp }: { onSignUp: () => void }) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [suspended, setSuspended] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const list: FieldErrors = {};
    if (!isEgyptMobile(normalizePhone(phone))) list.phone = PHONE_ERROR;
    if (!password) list.password = 'اكتب كلمة المرور.';
    setErrors(list);
    if (Object.keys(list).length) return void scrollToFirstError();
    setBusy(true);
    try {
      // On success the page reloads into the dashboard, so the button stays busy (no second sign-in).
      await signIn(phone, password);
    } catch (err) {
      setBusy(false);
      // Stopped by the platform: the whole page says so and how to reach it (owner 2026-12-14).
      if (err instanceof ApiError && err.code === 'store_suspended') return setSuspended(true);
      const message = errorMessage(err);
      setErrors(err instanceof ApiError && err.status === 401 ? { password: message } : {});
      reshowFieldErrors();
      notify.error('تعذّر تسجيل الدخول', { description: message });
    }
  };

  if (suspended) return <StoreClosedPage reason="suspended" onBack={() => setSuspended(false)} />;
  if (resetting)
    return (
      <div className="auth-dark min-h-svh bg-[var(--c-surface)] flex items-center justify-center px-4">
        <ResetPasswordForm onDone={() => setResetting(false)} />
      </div>
    );

  return (
    <div className="auth-dark min-h-svh bg-[var(--c-surface)] flex items-center justify-center px-4">
      <form onSubmit={submit} noValidate className="motion-enter w-full max-w-sm bg-[var(--c-surface)] border border-[var(--c-line)] rounded-surface shadow-xs p-6 space-y-4">
        <div className="text-center space-y-1">
          <h1 className="text-xl font-extrabold">
            <BrandLogo />
          </h1>
          <p className="text-xs text-[var(--c-text-2)]">سجّل الدخول لإدارة متجرك</p>
        </div>
        <Field label="رقم الموبايل" error={errors.phone}>
          <input type="tel" inputMode="numeric" dir="ltr" autoComplete="username" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
        </Field>
        <Field label="كلمة المرور" error={errors.password}>
          <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <button type="button" onClick={() => setResetting(true)} className="motion-micro block text-xs text-[var(--c-brand)] hover:text-[var(--c-brand)] cursor-pointer">
          نسيت كلمة المرور؟
        </button>
        <button
          type="submit"
          disabled={busy}
          className="motion-micro motion-press w-full h-10 flex items-center justify-center gap-2 bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] disabled:opacity-70 text-sm font-bold rounded-control cursor-pointer"
        >
          {busy ? <DotsSpinner /> : 'تسجيل الدخول'}
        </button>
        <p className="text-center text-xs text-[var(--c-text-2)]">
          ليس لديك حساب؟{' '}
          <button type="button" onClick={onSignUp} className="motion-micro text-xs font-bold text-[var(--c-brand)] hover:text-[var(--c-brand)] cursor-pointer">
            أنشئ متجرك
          </button>
        </p>
        {/* Back to the intro site (owner, 2026-12-13). */}
        <a href={`https://${platformSite()}/`} className="motion-micro block text-center text-xs text-[var(--c-text-2)] hover:text-[var(--c-brand)]">
          العودة إلى الموقع الرسمي
        </a>
      </form>
    </div>
  );
}
