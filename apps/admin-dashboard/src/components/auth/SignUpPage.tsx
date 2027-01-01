import { KeyRound, Store, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Field, PasswordInput, inputCls, integerDigits, reshowFieldErrors, scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ApiError, errorMessage } from '@/lib/api/client';
import { startSignup, verifySignup, type SignupDetails } from '@/lib/api/session';
import { notify } from '@/lib/notify';
import { PHONE_ERROR, isEgyptMobile, normalizePhone } from '@/lib/phone';
import { BrandLogo } from '@/components/common/BrandLogo';

/** Sign-up one step at a time (owner, 2026-12-13): two fields a step: the store, you, your sign-in, then the code. */
type Step = 'store' | 'account' | 'access' | 'code';
const STEPS: { id: Step; label: string }[] = [
  { id: 'store', label: 'المتجر' },
  { id: 'account', label: 'بياناتك' },
  { id: 'access', label: 'الدخول' },
  { id: 'code', label: 'التأكيد' },
];

/** Seconds before the code can be sent again. */
const RESEND_AFTER = 60;

const primaryBtn =
  'motion-micro motion-press w-full h-10 flex items-center justify-center gap-2 bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] disabled:opacity-70 text-sm font-bold rounded-control cursor-pointer';
const linkBtn = 'motion-micro text-xs font-bold text-[var(--c-brand)] hover:text-[var(--c-brand)] disabled:text-[var(--c-muted)] cursor-pointer';

/** The fields the API names in its answer, shown under their own inputs. */
const fieldsOf = (e: unknown): FieldErrors => (e instanceof ApiError ? e.fields : {});

/**
 * Creating a new store: the owner types the store and account details, the API sends a 6-digit
 * code on WhatsApp, and the right code creates the store and signs the owner in. Nothing is saved before the
 * code is confirmed. Shown from the sign-in screen when the dashboard runs on the API.
 */
export function SignUpPage({ onSignIn }: { onSignIn: () => void }) {
  const [details, setDetails] = useState<SignupDetails>({ storeName: '', storeSlug: '', name: '', phone: '', email: '', password: '' });
  const [step, setStep] = useState<Step>('store');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  // Where the code went, as the API says it (email until Meta approves the WhatsApp code template).
  const [sentNote, setSentNote] = useState('');

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  const set = (key: keyof SignupDetails) => (e: React.ChangeEvent<HTMLInputElement>) => setDetails((d) => ({ ...d, [key]: e.target.value }));

  const sendCode = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await startSignup({ ...details, storeSlug: details.storeSlug.trim().toLowerCase(), phone: normalizePhone(details.phone), email: details.email.trim() });
      setSentNote(res.message);
      setStep('code');
      setCode('');
      setErrors({});
      setWait(RESEND_AFTER);
      notify.success('تم إرسال كود التأكيد', { description: res.message });
    } catch (err) {
      const fields = fieldsOf(err);
      setErrors(fields);
      setStep(fields.storeName || fields.storeSlug ? 'store' : fields.name || fields.phone ? 'account' : 'access');
      reshowFieldErrors();
      notify.error('تعذّر إرسال الكود', { description: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const submitStore = (e: React.FormEvent) => {
    e.preventDefault();
    const list: FieldErrors = {};
    if (!details.storeName.trim()) list.storeName = 'اكتب اسم المتجر.';
    if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(details.storeSlug.trim().toLowerCase()))
      list.storeSlug = 'رابط المتجر من 3 إلى 50 حرفًا: أحرف إنجليزية صغيرة وأرقام وشرطات، ولا يبدأ ولا ينتهي بشرطة.';
    setErrors(list);
    if (Object.keys(list).length) return void scrollToFirstError();
    setStep('account');
  };

  const submitAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const list: FieldErrors = {};
    if (!details.name.trim()) list.name = 'اكتب اسمك.';
    if (!isEgyptMobile(normalizePhone(details.phone))) list.phone = PHONE_ERROR;
    setErrors(list);
    if (Object.keys(list).length) return void scrollToFirstError();
    setStep('access');
  };

  const submitAccess = (e: React.FormEvent) => {
    e.preventDefault();
    const list: FieldErrors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email.trim())) list.email = 'اكتب بريدًا إلكترونيًا صحيحًا.';
    if (details.password.length < 8) list.password = 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
    setErrors(list);
    if (Object.keys(list).length) return void scrollToFirstError();
    void sendCode();
  };

  const submitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setErrors({ code: 'اكتب الكود المكوّن من 6 أرقام.' });
      return void scrollToFirstError();
    }
    setBusy(true);
    try {
      // On success the page reloads into the new store, so the button stays busy (no second create).
      await verifySignup(normalizePhone(details.phone), code);
    } catch (err) {
      setBusy(false);
      const fields = fieldsOf(err);
      setErrors(fields.code ? { code: fields.code } : fields);
      // A refused store link, number or email means going back to the details.
      if (fields.storeSlug) setStep('store');
      else if (fields.phone) setStep('account');
      else if (fields.email) setStep('access');
      reshowFieldErrors();
      notify.error('تعذّر إنشاء الحساب', { description: errorMessage(err) });
    }
  };

  return (
    <div className="auth-dark min-h-svh bg-[var(--c-surface)] flex items-center justify-center px-4 py-6">
      {/* One step at a time (owner, 2026-12-13): store, account, then the code. */}
      <form
        onSubmit={step === 'store' ? submitStore : step === 'account' ? submitAccount : step === 'access' ? submitAccess : submitCode}
        noValidate
        className="motion-enter w-full max-w-md bg-[var(--c-surface)] border border-[var(--c-line)] rounded-surface shadow-xs p-6 space-y-5"
      >
        {/* Redesign (owner, 2026-12-13): logo, a clear title and the two steps of sign-up shown on top. */}
        <div className="text-center space-y-3">
          <h1 className="text-2xl font-extrabold">
            <BrandLogo />
          </h1>
          <p className="text-base text-[var(--c-text)]">{step === 'code' ? 'اكتب كود التأكيد المرسل' : 'أنشئ متجرك الجديد'}</p>
          {/* On a phone the name sits under its number, so the four steps stay inside the card. */}
          <ol className="grid grid-cols-4 sm:flex items-center justify-center gap-2 text-xs">
            {STEPS.map((s, i) => (
              <li key={s.id} className="flex flex-col sm:flex-row items-center gap-1.5 sm:gap-2" aria-current={step === s.id ? 'step' : undefined}>
                {i > 0 && <span className="hidden sm:block w-6 h-px bg-[var(--c-line)]" aria-hidden />}
                <span
                  className={`w-6 h-6 flex items-center justify-center rounded-badge ${step === s.id ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)]' : 'border border-[var(--c-line)] text-[var(--c-muted)]'}`}
                >
                  {i + 1}
                </span>
                <span className={step === s.id ? 'text-[var(--c-text)]' : 'text-[var(--c-muted)]'}>{s.label}</span>
              </li>
            ))}
          </ol>
        </div>

        {/* key: each step mounts afresh and slides in (owner, 2026-12-13). */}
        <div key={step} className="signup-step">
          {step === 'store' ? (
            <div className="max-w-sm mx-auto space-y-4">
              <section className="space-y-4 p-4 sm:p-5 bg-[var(--c-surface)] border border-[var(--c-line)] rounded-container">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-[var(--c-text)]">
                  <span className="w-8 h-8 flex items-center justify-center rounded-icon bg-[var(--c-brand)] text-[var(--c-on-brand)]">
                    <Store className="w-4 h-4" />
                  </span>
                  بيانات المتجر
                </h2>
                <Field label="اسم المتجر" error={errors.storeName}>
                  <input value={details.storeName} onChange={set('storeName')} autoComplete="organization" className={inputCls} />
                </Field>
                <Field label="رابط المتجر" hint="أحرف إنجليزية وأرقام وشرطات، مثل my-store" error={errors.storeSlug}>
                  <input value={details.storeSlug} onChange={set('storeSlug')} dir="ltr" autoCapitalize="none" className={inputCls} />
                </Field>
              </section>
              <button type="submit" className={primaryBtn}>
                التالي
              </button>
            </div>
          ) : step === 'account' ? (
            <div className="max-w-sm mx-auto space-y-4">
              <section className="space-y-4 p-4 sm:p-5 bg-[var(--c-surface)] border border-[var(--c-line)] rounded-container">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-[var(--c-text)]">
                  <span className="w-8 h-8 flex items-center justify-center rounded-icon bg-[var(--c-brand)] text-[var(--c-on-brand)]">
                    <UserRound className="w-4 h-4" />
                  </span>
                  بيانات حسابك
                </h2>
                <Field label="اسمك" error={errors.name}>
                  <input value={details.name} onChange={set('name')} autoComplete="name" className={inputCls} />
                </Field>
                <Field label="رقم الموبايل" hint="به يتم تسجيل الدخول" error={errors.phone}>
                  <input type="tel" inputMode="numeric" dir="ltr" value={details.phone} onChange={set('phone')} autoComplete="tel" className={inputCls} />
                </Field>
              </section>
              <button type="submit" className={primaryBtn}>
                التالي
              </button>
              <button type="button" onClick={() => setStep('store')} className={`${linkBtn} block mx-auto`}>
                رجوع
              </button>
            </div>
          ) : step === 'access' ? (
            <div className="max-w-sm mx-auto space-y-4">
              <section className="space-y-4 p-4 sm:p-5 bg-[var(--c-surface)] border border-[var(--c-line)] rounded-container">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-[var(--c-text)]">
                  <span className="w-8 h-8 flex items-center justify-center rounded-icon bg-[var(--c-brand)] text-[var(--c-on-brand)]">
                    <KeyRound className="w-4 h-4" />
                  </span>
                  بيانات الدخول
                </h2>
                <Field label="البريد الإلكتروني" error={errors.email}>
                  <input type="email" dir="ltr" value={details.email} onChange={set('email')} autoComplete="email" className={inputCls} />
                </Field>
                <Field label="كلمة المرور" hint="8 أحرف على الأقل" error={errors.password}>
                  <PasswordInput value={details.password} onChange={set('password')} autoComplete="new-password" />
                </Field>
              </section>
              <button type="submit" disabled={busy} className={primaryBtn}>
                {busy ? <DotsSpinner /> : 'إرسال كود التأكيد'}
              </button>
              <button type="button" onClick={() => setStep('account')} disabled={busy} className={`${linkBtn} block mx-auto`}>
                رجوع
              </button>
            </div>
          ) : (
            <div className="max-w-sm mx-auto space-y-4">
              <p className="text-xs text-[var(--c-text-2)] text-center">{sentNote} الكود من 6 أرقام وصالح لمدة 10 دقائق.</p>
              <Field label="كود التأكيد" error={errors.code}>
                <input
                  value={code}
                  onChange={(e) => setCode(integerDigits(e.target.value).slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  dir="ltr"
                  autoFocus
                  className={`${inputCls} text-center tracking-[0.5em] text-lg font-bold`}
                />
              </Field>
              <button type="submit" disabled={busy} className={primaryBtn}>
                {busy ? <DotsSpinner /> : 'تأكيد وإنشاء المتجر'}
              </button>
              <div className="flex items-center justify-between">
                <button type="button" onClick={() => void sendCode()} disabled={busy || wait > 0} className={linkBtn}>
                  {wait > 0 ? `إعادة الإرسال بعد ${wait} ثانية` : 'إعادة إرسال الكود'}
                </button>
                <button type="button" onClick={() => setStep('access')} disabled={busy} className={linkBtn}>
                  تعديل البيانات
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="text-center text-xs text-[var(--c-text-2)]">
          لديك حساب بالفعل؟{' '}
          <button type="button" onClick={onSignIn} className={linkBtn}>
            تسجيل الدخول
          </button>
        </p>
      </form>
    </div>
  );
}
