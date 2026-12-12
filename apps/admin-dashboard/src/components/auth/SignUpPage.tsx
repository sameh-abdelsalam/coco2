import { useEffect, useState } from 'react';
import { Field, inputCls, integerDigits, reshowFieldErrors, scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ApiError, errorMessage } from '@/lib/api/client';
import { startSignup, verifySignup, type SignupDetails } from '@/lib/api/session';
import { notify } from '@/lib/notify';
import { PHONE_ERROR, isEgyptMobile, normalizePhone } from '@/lib/phone';
import { BrandLogo } from '@/components/common/BrandLogo';

/** Seconds before the code can be sent again. */
const RESEND_AFTER = 60;

const primaryBtn =
  'motion-micro motion-press w-full h-10 flex items-center justify-center gap-2 bg-[#0F9D58] text-white hover:bg-[#0B5E3B] disabled:opacity-70 text-sm font-bold rounded-control cursor-pointer';
const linkBtn = 'motion-micro text-xs font-bold text-[#0B5E3B] hover:text-[#0F9D58] disabled:text-[#737373] cursor-pointer';

/** The fields the API names in its answer, shown under their own inputs. */
const fieldsOf = (e: unknown): FieldErrors => (e instanceof ApiError ? e.fields : {});

/**
 * Creating a new store: the owner types the store and account details, the API sends a 6-digit
 * code on WhatsApp, and the right code creates the store and signs the owner in. Nothing is saved before the
 * code is confirmed. Shown from the sign-in screen when the dashboard runs on the API.
 */
export function SignUpPage({ onSignIn }: { onSignIn: () => void }) {
  const [details, setDetails] = useState<SignupDetails>({ storeName: '', storeSlug: '', name: '', phone: '', email: '', password: '' });
  const [step, setStep] = useState<'details' | 'code'>('details');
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
      setErrors(fieldsOf(err));
      setStep('details');
      reshowFieldErrors();
      notify.error('تعذّر إرسال الكود', { description: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const submitDetails = (e: React.FormEvent) => {
    e.preventDefault();
    const list: FieldErrors = {};
    if (!details.storeName.trim()) list.storeName = 'اكتب اسم المتجر.';
    if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(details.storeSlug.trim().toLowerCase()))
      list.storeSlug = 'رابط المتجر من 3 إلى 50 حرفًا: أحرف إنجليزية صغيرة وأرقام وشرطات، ولا يبدأ ولا ينتهي بشرطة.';
    if (!details.name.trim()) list.name = 'اكتب اسمك.';
    if (!isEgyptMobile(normalizePhone(details.phone))) list.phone = PHONE_ERROR;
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
      if (fields.storeSlug || fields.phone || fields.email) setStep('details');
      reshowFieldErrors();
      notify.error('تعذّر إنشاء الحساب', { description: errorMessage(err) });
    }
  };

  return (
    <div className="min-h-svh bg-[#FFFFFF] flex items-center justify-center px-4 py-6">
      {/* Wide window (owner, 2026-11-26): store and account details side by side on larger screens. */}
      <form
        onSubmit={step === 'details' ? submitDetails : submitCode}
        noValidate
        className="motion-enter w-full max-w-3xl bg-white border border-[#C8C8C8] rounded-surface shadow-xs p-6 space-y-5"
      >
        <div className="text-center space-y-1">
          <h1 className="text-xl font-extrabold">
            <BrandLogo />
          </h1>
          <p className="text-xs text-[#555555]">{step === 'details' ? 'أنشئ متجرك الجديد' : 'اكتب كود التأكيد المرسل'}</p>
        </div>

        {step === 'details' ? (
          <>
            <div className="grid gap-5 md:grid-cols-2 md:gap-6">
              <section className="space-y-4">
                <h2 className="text-sm font-extrabold text-[#333333] border-b border-[#0F9D58]/30 pb-2">بيانات المتجر</h2>
                <Field label="اسم المتجر" error={errors.storeName}>
                  <input value={details.storeName} onChange={set('storeName')} autoComplete="organization" className={inputCls} />
                </Field>
                <Field label="رابط المتجر" hint="أحرف إنجليزية وأرقام وشرطات، مثل my-store" error={errors.storeSlug}>
                  <input value={details.storeSlug} onChange={set('storeSlug')} dir="ltr" autoCapitalize="none" className={inputCls} />
                </Field>
              </section>
              <section className="space-y-4">
                <h2 className="text-sm font-extrabold text-[#333333] border-b border-[#0F9D58]/30 pb-2">بيانات حسابك</h2>
                <Field label="اسمك" error={errors.name}>
                  <input value={details.name} onChange={set('name')} autoComplete="name" className={inputCls} />
                </Field>
                <Field label="رقم الموبايل" hint="به يتم تسجيل الدخول" error={errors.phone}>
                  <input type="tel" inputMode="numeric" dir="ltr" value={details.phone} onChange={set('phone')} autoComplete="tel" className={inputCls} />
                </Field>
                <Field label="البريد الإلكتروني" error={errors.email}>
                  <input type="email" dir="ltr" value={details.email} onChange={set('email')} autoComplete="email" className={inputCls} />
                </Field>
                <Field label="كلمة المرور" hint="8 أحرف على الأقل" error={errors.password}>
                  <input type="password" dir="ltr" value={details.password} onChange={set('password')} autoComplete="new-password" className={inputCls} />
                </Field>
              </section>
            </div>
            <div className="max-w-sm mx-auto">
              <button type="submit" disabled={busy} className={primaryBtn}>
                {busy ? <DotsSpinner /> : 'إرسال كود التأكيد'}
              </button>
            </div>
          </>
        ) : (
          <div className="max-w-sm mx-auto space-y-4">
            <p className="text-xs text-[#555555] text-center">{sentNote} الكود من 6 أرقام وصالح لمدة 10 دقائق.</p>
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
              <button type="button" onClick={() => setStep('details')} disabled={busy} className={linkBtn}>
                تعديل البيانات
              </button>
            </div>
          </div>
        )}

        <p className="text-center text-xs text-[#555555]">
          لديك حساب بالفعل؟{' '}
          <button type="button" onClick={onSignIn} className={linkBtn}>
            تسجيل الدخول
          </button>
        </p>
      </form>
    </div>
  );
}
