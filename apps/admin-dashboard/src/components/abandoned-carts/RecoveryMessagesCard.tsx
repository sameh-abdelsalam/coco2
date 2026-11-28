import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { FieldError, scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import { useCollection } from '@/lib/collection';
import { recoverySettingsStore, type RecoveryMessage, type RecoverySettings } from '@/lib/abandoned-carts-store';
import { useWhatsApp, whatsappReady } from '@/lib/api/whatsapp-api';
import { discountStateOf, discountsStore } from '@/lib/discounts-store';
import { notify } from '@/lib/notify';
import { loadRecoverySettings, saveRecoverySettings } from '@/lib/api/carts-api';
import { errorMessage } from '@/lib/api/client';
import { RecoveryMessageBlock } from './RecoveryMessageBlock';
import { RecoveryOptions } from './RecoveryOptions';

/**
 * Abandoned carts settings: WhatsApp messages on/off, when a cart counts as abandoned, up to three
 * messages (each with its own switch, delay, text and discount code), quiet hours, weekly limit,
 * customers with a low delivery rate and the low-stock line. Saved on the API (`carts-api.ts`);
 * koko-worker sends the messages.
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

  const set = (patch: Partial<RecoverySettings>) => setDraft((d) => ({ ...d, ...patch }));
  const setMessage = (index: number, patch: Partial<RecoveryMessage>) =>
    setDraft((d) => ({ ...d, messages: d.messages.map((m, i) => (i === index ? { ...m, ...patch } : m)) }));

  const saveSettings = async () => {
    const failed = await saveRecoverySettings(draft);
    setErrors(failed?.fields ?? {});
    if (failed) {
      notify.error('تعذّر حفظ إعدادات السلات المتروكة', { description: failed.message });
      scrollToFirstError();
      return;
    }
    notify.success('تم حفظ إعدادات السلات المتروكة');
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
          <h2 className="text-sm sm:text-base font-bold text-[#333333]">إعدادات السلات المتروكة ورسائل الاسترجاع</h2>
          <p className="text-xs text-[#555555] mt-0.5 leading-relaxed">
            تُرسل من رقم واتساب المتجر المربوط، وتتوقف فور إكمال العميل طلبه. كل رسالة وكل خيار يمكنك تشغيله أو إيقافه وتعديله.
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
        description="تُرسل الرسائل المفعّلة تلقائيًا لكل سلة متروكة بحسب توقيت كل رسالة. السلات تُسجل في الجدول سواء كانت الرسائل مفعّلة أم لا."
        className="p-3 rounded-container bg-[#F4FBF7] border border-[#C8C8C8]"
      />

      <RecoveryOptions draft={draft} set={set} errors={errors} />

      {draft.messages.map((m, i) => (
        <RecoveryMessageBlock key={i} index={i} message={m} onChange={(p) => setMessage(i, p)} coupons={activeCoupons} errors={errors} disabled={!whatsappConnected} />
      ))}
      <FieldError message={errors.messages} />

      <div className="flex items-center justify-end gap-3">
        {savedNote && <span className="motion-enter text-xs font-bold text-[#0B5E3B]">تم حفظ الإعدادات.</span>}
        <button
          type="button"
          onClick={saveSettings}
          disabled={!dirty}
          className="motion-micro motion-press px-6 py-2.5 bg-[#0F9D58] text-white hover:bg-[#0B5E3B] text-sm font-bold rounded-control cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          حفظ الإعدادات
        </button>
      </div>
    </section>
  );
};
