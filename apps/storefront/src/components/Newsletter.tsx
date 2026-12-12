import React, { useEffect, useState } from 'react';
import { Check, Mail } from 'lucide-react';
import { coco, CocoError } from '../coco/client';

export const Newsletter: React.FC = () => {
  const [email, setEmail] = useState('');
  const [showInput, setShowInput] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The thank-you line resets after a while; the timer is cleared when the section unmounts.
  useEffect(() => {
    if (!subscribed) return;
    const timer = setTimeout(() => {
      setSubscribed(false);
      setEmail('');
      setShowInput(false);
    }, 4500);
    return () => clearTimeout(timer);
  }, [subscribed]);

  // The address really reaches the store's subscribers (POST /storefront/newsletter, the same
  // call the theme block makes); the thank-you line shows only after the server took it.
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await coco.post('/newsletter', { email: email.trim(), phone: '', source: window.location.pathname });
      setSubscribed(true);
    } catch (err) {
      const fields = err instanceof CocoError ? err.fields : {};
      setError(fields.email || (err instanceof Error ? err.message : 'تعذر الاشتراك، حاول مرة أخرى.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id="newsletter" className="relative z-10 w-full my-auto py-2 sm:py-4">
      <div className="w-full">
        <div className="max-w-[850px]">
          {/* Main Newsletter Heading */}
          <h2 className="text-[28px] sm:text-[38px] md:text-[44px] font-bold text-white tracking-tight leading-[1.2]">اشترك ليصلك كل جديد في المتجر</h2>

          {/* Subscribe Action or Form */}
          <div className="mt-5 sm:mt-7">
            {subscribed ? (
              <div className="inline-flex items-center gap-2.5 px-6 py-3 rounded-full bg-[#d8f946]/20 border border-[#d8f946]/40 text-white text-xs sm:text-sm font-medium">
                <Check className="w-4 h-4 text-[#d8f946]" />
                <span>تم اشتراكك بنجاح، وسيصلك كل جديد في المتجر.</span>
              </div>
            ) : showInput ? (
              <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 max-w-md">
                <div className="relative flex-1">
                  <Mail className="w-4 h-4 text-neutral-400 absolute right-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="اكتب بريدك الإلكتروني"
                    aria-label="البريد الإلكتروني"
                    autoComplete="email"
                    className="w-full pr-11 pl-4 py-3 rounded-full bg-[#1b1b1d] border border-white/20 text-white text-xs sm:text-sm placeholder:text-neutral-500 focus:outline-none focus:border-[#d8f946] text-right"
                    autoFocus
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-7 py-3 rounded-full bg-gradient-to-r from-[#d8f946] to-[#92ea5a] hover:from-[#e1ff54] hover:to-[#9ef267] text-neutral-950 font-semibold text-xs sm:text-[13px] tracking-wide shadow-[0_4px_20px_rgba(216,249,70,0.25)] hover:scale-[1.03] transition-all cursor-pointer whitespace-nowrap"
                >
                  {busy ? 'جاري الاشتراك...' : 'تأكيد الاشتراك'}
                </button>
              </form>
            ) : (
              <button
                type="button"
                id="newsletter-subscribe-btn"
                onClick={() => setShowInput(true)}
                className="px-7 sm:px-8 py-3 rounded-full bg-gradient-to-r from-[#d8f946] to-[#92ea5a] hover:from-[#e1ff54] hover:to-[#9ef267] text-neutral-950 font-semibold text-xs sm:text-[13px] tracking-wide shadow-[0_4px_20px_rgba(216,249,70,0.25)] hover:shadow-[0_6px_28px_rgba(216,249,70,0.4)] hover:scale-[1.03] active:scale-95 transition-all cursor-pointer"
              >
                اشترك في نشرة المتجر
              </button>
            )}
            {error && (
              <p role="alert" className="mt-3 text-xs text-red-400">
                {error}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
