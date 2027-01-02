import { waitWords } from '@/lib/wait-words';
import React, { useEffect, useRef, useState } from 'react';
import { MessageSquareText, Send, UsersRound } from 'lucide-react';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { FieldError, scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { useSectionSaves } from '@/lib/section-save';
import { QuietHoursCard } from '@/components/abandoned-carts/QuietHoursCard';
import { FreeTextCard } from '@/components/abandoned-carts/FreeTextCard';
import { Switch } from '@/components/ui/switch';
import { useCollection } from '@/lib/collection';
import { recoverySettingsStore, type RecoveryMessage, type RecoverySettings } from '@/lib/abandoned-carts-store';
import { useWhatsAppNeed } from '@/lib/needs';
import { currentUser } from '@/lib/api/session';
import { notify } from '@/lib/notify';
import { loadRecoverySettings, saveRecoverySettings } from '@/lib/api/carts-api';
import { errorMessage } from '@/lib/api/client';
import { RecoveryMessageBlock } from './RecoveryMessageBlock';
import { RecoveryOptions } from './RecoveryOptions';
import { StatusNote } from '@/components/data-table/status-note';
import { WaitInput } from '@/components/common/WaitInput';

/**
 * Abandoned carts settings: WhatsApp messages on/off, when a cart counts as abandoned, up to three
 * messages (each with its own switch, delay and discount code; the text is Meta's approved cart
 * template), quiet hours, weekly limit and customers with a low delivery rate. Saved on the API (`carts-api.ts`);
 * coco-worker sends the messages.
 */
export const RecoveryMessagesCard: React.FC = () => {
  const [settingsList] = useCollection(recoverySettingsStore);
  const need = useWhatsAppNeed('إرسال رسائل السلات المتروكة', ['cart_reminder_1', 'cart_reminder_2', 'cart_reminder_3']);
  const saved = settingsList[0];

  const [draft, setDraft] = useState<RecoverySettings>(saved);
  const [errors, setErrors] = useState<FieldErrors>({});
  // Until the server's setting is read, the draft is only the local default: editing or saving
  // then would write defaults over the real setting, so both cards stay locked meanwhile.
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const touched = useRef(false);

  // The saved setting comes from the server when the page opens; it never overwrites typing.
  useEffect(() => {
    let alive = true;
    loadRecoverySettings().then(
      () => {
        if (!alive) return;
        setLoaded(true);
        if (!touched.current) setDraft(recoverySettingsStore.get('default') ?? saved);
      },
      (e) => {
        if (!alive) return;
        setLoadFailed(true);
        notify.error('تعذّر تحميل رسائل الاسترجاع', { description: errorMessage(e) });
      },
    );
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: Partial<RecoverySettings>) => {
    touched.current = true;
    setDraft((d) => ({ ...d, ...patch }));
  };
  const setMessage = (index: number, patch: Partial<RecoveryMessage>) => {
    touched.current = true;
    setDraft((d) => ({ ...d, messages: d.messages.map((m, i) => (i === index ? { ...m, ...patch } : m)) }));
  };

  // One save a step, each sending only its own fields.
  const section = useSectionSaves<RecoverySettings>({
    saved,
    draft,
    setDraft,
    send: async (payload, scope) => {
      const failed = await saveRecoverySettings(payload);
      setErrors(failed?.fields ?? {});
      if (failed) {
        notify.error('تعذّر حفظ إعدادات السلات المتروكة', { description: failed.message });
        scrollToFirstError();
        return failed.message;
      }
      notify.success('تم حفظ إعدادات السلات المتروكة');
      setDraft((d) => scope(recoverySettingsStore.get('default') ?? payload, d));
      return undefined;
    },
  });
  const part = (id: string, keys: (keyof RecoverySettings)[]) => section(id, (from, onto) => ({ ...onto, ...Object.fromEntries(keys.map((k) => [k, from[k]])) }));
  const locked = !!need || !loaded;

  return (
    <div className="space-y-3">
      {loadFailed && <StatusNote tone="danger" text="تعذّر تحميل إعدادات رسائل الاسترجاع، فهي مقفولة حتى تُقرأ من الخادم. أعد فتح الصفحة للمحاولة مرة أخرى." />}
      <SettingsSteps team need={need}>
        <SettingsStep
          id="sending"
          icon={Send}
          title="تشغيل رسائل الاسترجاع"
          description="هل تُرسل رسالة واتساب للعميل الذي ترك سلته؟ ومتى تُعتبر السلة متروكة؟"
          example={`عميل كتب رقمه ثم خرج دون إكمال الطلب: بعد ${waitWords(draft.abandonAfterMinutes, 'minute')} تظهر سلته في الجدول${draft.enabled ? '، ويبدأ حساب مواعيد رسائلها' : ''}.`}
          affects="كل السلات. تُسجل السلة في الجدول حتى لو كانت الرسائل متوقفة، وتتوقف الرسائل فور إكمال العميل طلبه."
          section={part('sending', ['enabled', 'abandonAfterMinutes'])}
          locked={locked}
        >
          <Switch
            checked={draft.enabled}
            onChange={(v) => set({ enabled: v })}
            label="إرسال الرسائل تلقائيًا"
            className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
          />
          <WaitInput
            label="تُعتبر السلة متروكة بعد"
            hint="من آخر نشاط للعميل بعد كتابة رقمه، من 5 دقائق إلى يوم واحد."
            error={errors.abandonAfterMinutes}
            value={draft.abandonAfterMinutes}
            base="minute"
            units={['minute', 'hour', 'day']}
            onChange={(abandonAfterMinutes) => set({ abandonAfterMinutes })}
          />
        </SettingsStep>

        <SettingsStep
          id="messages"
          icon={MessageSquareText}
          title="الرسائل ومواعيدها"
          description="كم رسالة تُرسل؟ ومتى؟ وهل معها كود خصم؟"
          example="الرسالة الأولى بعد 30 دقيقة بدون خصم، والثانية بعد يوم مع خصم 5%، والثالثة بعد يومين مع خصم 10%."
          affects="ما يصل للعميل وتكلفته: كل رسالة تسويق يدفع المتجر مقابلها إلى Meta. النص ثابت ومعتمد من Meta."
          section={part('messages', ['messages'])}
          locked={locked}
        >
          {draft.messages.map((m, i) => (
            <RecoveryMessageBlock key={i} index={i} message={m} onChange={(p) => setMessage(i, p)} errors={errors} disabled={locked} />
          ))}
          <FieldError message={errors.messages} />
        </SettingsStep>

        <SettingsStep
          id="who"
          icon={UsersRound}
          title="من تصله الرسائل"
          description="أي السلات والعملاء تستحق إرسال رسالة؟"
          example="إذا كانت أقل قيمة للسلة 200 ج.م وأقصى عدد 3 رسائل في الأسبوع: سلة بقيمة 90 ج.م لا تُرسل لها رسالة، وعميل ترك 5 سلات لا تصله أكثر من 3 رسائل."
          affects="رسائل الاسترجاع فقط. السلة التي لا تُرسل لها رسالة تبقى ظاهرة في الجدول."
          section={part('who', ['minCartValue', 'weeklyLimit', 'skipLowRate', 'minDeliveryRate'])}
          locked={locked}
        >
          <RecoveryOptions draft={draft} set={set} errors={errors} />
        </SettingsStep>

        {/* Only the owner saves the store settings these two belong to. */}
        {currentUser()?.role === 'owner' && (
          <>
            <QuietHoursCard />
            <FreeTextCard />
          </>
        )}
      </SettingsSteps>
    </div>
  );
};
