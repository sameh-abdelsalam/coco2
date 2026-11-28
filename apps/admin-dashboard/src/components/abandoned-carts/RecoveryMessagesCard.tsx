import React, { useEffect, useState } from 'react';
import { Collapse } from '@/components/ui/collapse';
import { AlertTriangle, MessageSquareText } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { cn } from 'cn';
import { FieldError, inputCls, scrollToFirstError, textareaCls, type FieldErrors } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import { useCollection } from '@/lib/collection';
import { recoverySettingsStore, type RecoverySettings } from '@/lib/abandoned-carts-store';
import { useWhatsApp, whatsappReady } from '@/lib/api/whatsapp-api';
import { discountStateOf, discountValueLabel, discountsStore } from '@/lib/discounts-store';
import { notify } from '@/lib/notify';
import { loadRecoverySettings, saveRecoverySettings } from '@/lib/api/carts-api';
import { errorMessage } from '@/lib/api/client';
import { DEFAULT_FIRST, DEFAULT_SECOND, chipCls } from './carts-config';

/**
 * WhatsApp recovery messages: on/off, two timed messages and an optional discount code with the
 * second. Saved on the API (`carts-api.ts`); koko-worker sends the messages after their delays.
 */
export const RecoveryMessagesCard: React.FC = () => {
  const [discounts] = useCollection(discountsStore);
  const [settingsList] = useCollection(recoverySettingsStore);
  const whatsappConnected = whatsappReady(useWhatsApp());
  const saved = settingsList[0];

  const [draft, setDraft] = useState<RecoverySettings>(saved);
  const [savedNote, setSavedNote] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  // The saved setting comes from the server when the page opens.
  useEffect(() => {
    loadRecoverySettings().then(() => setDraft(recoverySettingsStore.get('default') ?? saved), (e) => notify.error('تعذّر تحميل رسائل الاسترجاع', { description: errorMessage(e) }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const activeCoupons = discounts.filter((d) => discountStateOf(d) === 'active');

  const setMessage = (which: 'first' | 'second', patch: Partial<RecoverySettings['first']>) =>
    setDraft((d) => ({ ...d, [which]: { ...d[which], ...patch } }));

  const saveSettings = async () => {
    const failed = await saveRecoverySettings(draft);
    setErrors(failed?.fields ?? {});
    if (failed) {
      notify.error('تعذّر حفظ رسائل الاسترجاع', { description: failed.message });
      scrollToFirstError();
      return;
    }
    notify.success('تم حفظ رسائل الاسترجاع');
    setSavedNote(true);
    setTimeout(() => setSavedNote(false), 2000);
  };

  return (
    <section className="motion-enter bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-4 sm:p-5 space-y-4">
      <header className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-icon bg-[#EAF7F0] text-[#25D366] flex items-center justify-center shrink-0">
          <SiWhatsapp className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#333333]">رسائل واتساب لاسترجاع السلة</h2>
          <p className="text-xs text-[#555555] mt-0.5 leading-relaxed">
            تُرسل من رقم واتساب المتجر المربوط، وتتوقف إذا طلب العميل. يجب أن يكون رقم واتساب مربوطًا ومفعّلًا.
          </p>
        </div>
      </header>

      {!whatsappConnected && (
        <div role="note" className="flex items-start gap-2 p-3 rounded-container bg-amber-50 border border-amber-300 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>واتساب غير مربوط بعد، لذلك المفاتيح متوقفة. اربط رقم واتساب المتجر ثم عد إلى هنا لتشغيل الرسائل.</span>
        </div>
      )}

      <Switch
        checked={draft.enabled}
        onChange={(v) => setDraft((d) => ({ ...d, enabled: v }))}
        disabled={!whatsappConnected}
        label="تشغيل الرسائل"
        description="تُرسل الرسالتان تلقائيًا لكل سلة متروكة بحسب التوقيت المحدد."
        className="p-3 rounded-container bg-[#F4FBF7] border border-[#C8C8C8]"
      />

      {(['first', 'second'] as const).map((which) => {
        const m = draft[which];
        const isSecond = which === 'second';
        return (
          <div key={which} className="rounded-container border border-[#C8C8C8] p-3 space-y-3">
            <h3 className="text-xs font-bold text-[#333333] flex items-center gap-1.5 pb-1.5 border-b border-[#0F9D58]/30">
              <MessageSquareText className="w-4 h-4 text-[#0F9D58]" />
              {isSecond ? 'الرسالة الثانية' : 'الرسالة الأولى'}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-[14rem_1fr] gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-[#555555]">تُرسل بعد آخر نشاط بمدة</span>
                <div className="relative">
                  <input
                    value={String(m.delayMinutes)}
                    onChange={(e) => setMessage(which, { delayMinutes: Number(e.target.value.replace(/\D/g, '')) || 0 })}
                    inputMode="numeric"
                    className={cn(inputCls, 'pl-14')}
                  />
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#555555]">دقيقة</span>
                </div>
                <FieldError message={errors[which]} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-[#555555]">نص الرسالة</span>
                <textarea
                  value={m.text}
                  onChange={(e) => setMessage(which, { text: e.target.value })}
                  rows={3}
                  placeholder={isSecond ? DEFAULT_SECOND : DEFAULT_FIRST}
                  className={textareaCls}
                />
                <span className="text-[11px] text-[#737373]">
                  {isSecond
                    ? 'يُضاف سطر الخصم تلقائيًا في نهاية النص، فلا داعي لكتابة {coupon}. '
                    : 'اتركه فارغًا لاستخدام النص الجاهز. '}
                  يمكنك استخدام: <span dir="ltr" className="font-mono">{'{name} {store} {link}'}</span>
                </span>
              </label>
            </div>

            {isSecond && (
              <div className="space-y-2">
                <Switch
                  checked={draft.sendCoupon}
                  onChange={(v) => setDraft((d) => ({ ...d, sendCoupon: v, couponId: v ? d.couponId ?? activeCoupons[0]?.id : d.couponId }))}
                  disabled={!whatsappConnected}
                  label="إرسال كود خصم مع الرسالة الثانية"
                  description="عند تشغيله تختار كودًا من أكواد الخصم، وتُعدَّل الرسالة تلقائيًا لتخبر العميل بالخصم وقيمته."
                  className="p-3 rounded-container bg-[#F4FBF7] border border-[#C8C8C8]"
                />
                <Collapse open={!!(draft.sendCoupon)} innerClassName="pt-2">
                  <div role="radiogroup" aria-label="كود الخصم" className="flex flex-wrap gap-1.5">
                    {activeCoupons.length === 0 ? (
                      <span className="text-xs text-[#737373]">لا توجد أكواد خصم نشطة. أضف كودًا من صفحة أكواد الخصم.</span>
                    ) : (
                      activeCoupons.map((d) => (
                        <button key={d.id} type="button" role="radio" aria-checked={draft.couponId === d.id} onClick={() => setDraft((s) => ({ ...s, couponId: d.id }))} className={chipCls(draft.couponId === d.id)}>
                          <span className="font-mono" dir="ltr">{d.code}</span>
                          <span className="opacity-80">({discountValueLabel(d)})</span>
                        </button>
                      ))
                    )}
                  </div>
                </Collapse>
                <FieldError message={errors.coupon} />
              </div>
            )}
          </div>
        );
      })}

      <div className="flex items-center justify-end gap-3">
        {savedNote && <span className="motion-enter text-xs font-bold text-[#0B5E3B]">تم حفظ الإعدادات.</span>}
        <button
          type="button"
          onClick={saveSettings}
          disabled={!dirty}
          className="motion-micro motion-press px-6 py-2.5 bg-[#0F9D58] text-white hover:bg-[#0B5E3B] text-sm font-bold rounded-control cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          حفظ إعدادات الرسائل
        </button>
      </div>
    </section>
  );
};
