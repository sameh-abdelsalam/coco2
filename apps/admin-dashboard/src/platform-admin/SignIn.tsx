import { useRef, useState } from 'react';
import { Field, inputCls, integerDigits, reshowFieldErrors, scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { notify } from '@/lib/notify';
import { platformApi, PlatformError } from './api';
import { BrandLogo } from '@/components/common/BrandLogo';

const primaryBtn =
  'motion-micro motion-press w-full h-10 flex items-center justify-center gap-2 bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] disabled:opacity-70 text-sm font-medium rounded-control cursor-pointer';
const linkBtn = 'motion-micro block text-xs text-[var(--c-brand)] hover:text-[var(--c-brand)] cursor-pointer';

/**
 * Sign-in to the platform admin panel. The first time, and after a forgotten password, the admin asks
 * for a code by email and sets the password with it (owner 2026-12-07).
 */
export function SignIn({ onIn }: { onIn: (email: string) => void }) {
  const [mode, setMode] = useState<'login' | 'code'>('login');
  const [codeSent, setCodeSent] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const run = async (list: FieldErrors, work: () => Promise<void>) => {
    if (busyRef.current) return;
    setErrors(list);
    if (Object.keys(list).length) return void scrollToFirstError();
    busyRef.current = true;
    setBusy(true);
    try {
      await work();
    } catch (err) {
      const fields = err instanceof PlatformError ? err.fields : {};
      setErrors(err instanceof PlatformError && err.status === 401 ? { password: err.message } : fields);
      reshowFieldErrors();
      notify.error('تعذر إتمام الطلب', { description: err instanceof Error ? err.message : '' });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const list: FieldErrors = {};
    if (!email.trim()) list.email = 'اكتب البريد الإلكتروني.';
    if (mode === 'login') {
      if (!password) list.password = 'اكتب كلمة المرور.';
      return run(list, async () => onIn((await platformApi.login(email.trim().toLowerCase(), password)).email));
    }
    if (!codeSent)
      return run(list, async () => {
        notify.success('تم إرسال الطلب', { description: (await platformApi.sendCode(email.trim().toLowerCase())).message });
        setCodeSent(true);
      });
    if (!/^\d{6}$/.test(code.trim())) list.code = 'اكتب الكود المكون من 6 أرقام.';
    if (password.length < 12) list.password = 'كلمة المرور 12 حرفًا على الأقل.';
    return run(list, async () => {
      const { email: who } = await platformApi.setPassword(email.trim().toLowerCase(), code, password);
      notify.success('تم تعيين كلمة المرور');
      onIn(who);
    });
  };

  const switchMode = (m: 'login' | 'code') => {
    setMode(m);
    setCodeSent(false);
    setCode('');
    setPassword('');
    setErrors({});
  };

  return (
    <div className="min-h-svh flex items-center justify-center px-4">
      <form onSubmit={submit} noValidate className="motion-enter w-full max-w-sm bg-[var(--c-surface)] border border-[var(--c-line)] rounded-surface shadow-xs p-6 space-y-4">
        <div className="text-center space-y-1">
          <h1 className="text-xl font-medium">
            <BrandLogo />
          </h1>
          <p className="text-xs text-[var(--c-text-2)]">{mode === 'login' ? 'لوحة إدارة المنصة' : 'تعيين كلمة المرور بكود يصل إلى البريد'}</p>
        </div>
        <Field label="البريد الإلكتروني" error={errors.email}>
          <input type="email" dir="ltr" autoComplete="username" value={email} disabled={codeSent} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
        </Field>
        {mode === 'code' && codeSent && (
          <Field label="الكود" hint="الكود المرسل إلى البريد، صالح 10 دقائق." error={errors.code}>
            <input
              inputMode="numeric"
              dir="ltr"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(integerDigits(e.target.value))}
              className={inputCls}
            />
          </Field>
        )}
        {(mode === 'login' || codeSent) && (
          <Field label={mode === 'login' ? 'كلمة المرور' : 'كلمة المرور الجديدة'} hint={mode === 'code' ? '12 حرفًا على الأقل.' : undefined} error={errors.password}>
            <input
              type="password"
              dir="ltr"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputCls}
            />
          </Field>
        )}
        <button type="submit" disabled={busy} className={primaryBtn}>
          {busy ? <DotsSpinner /> : mode === 'login' ? 'تسجيل الدخول' : codeSent ? 'حفظ كلمة المرور والدخول' : 'إرسال الكود'}
        </button>
        {mode === 'code' && codeSent && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run({}, async () => {
                notify.success('تم إرسال الطلب', { description: (await platformApi.sendCode(email.trim().toLowerCase())).message });
                setCode('');
              })
            }
            className={linkBtn}
          >
            إرسال كود جديد
          </button>
        )}
        {mode === 'login' ? (
          <button type="button" onClick={() => switchMode('code')} className={linkBtn}>
            أول دخول أو نسيت كلمة المرور؟
          </button>
        ) : (
          <button type="button" onClick={() => switchMode('login')} className={linkBtn}>
            العودة إلى تسجيل الدخول
          </button>
        )}
      </form>
    </div>
  );
}
