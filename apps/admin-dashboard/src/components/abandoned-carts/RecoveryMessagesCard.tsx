import React, { useEffect, useRef, useState } from 'react';
import { META_AGE } from '@/lib/api/inbox-api';
import { Card } from '@/components/ui/card';
import { MessageSquareText } from 'lucide-react';
import { ConnectFirst, NeedsConnection } from '@/components/common/NeedsConnection';
import { BrandTile, WhatsAppIcon } from '@/components/common/BrandIcons';
import { FieldError, SectionActions, scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { useSectionSaves } from '@/lib/section-save';
import { QuietHoursCard } from '@/components/settings/QuietHoursCard';
import { FreeTextCard } from '@/components/abandoned-carts/FreeTextCard';
import { Switch } from '@/components/ui/switch';
import { useCollection } from '@/lib/collection';
import { recoverySettingsStore, type RecoveryMessage, type RecoverySettings } from '@/lib/abandoned-carts-store';
import { fetchOfficialConfirm, useWhatsApp, whatsappReady } from '@/lib/api/whatsapp-api';
import { useLastSeen } from '@/lib/last-seen';
import { notify } from '@/lib/notify';
import { loadRecoverySettings, saveRecoverySettings } from '@/lib/api/carts-api';
import { errorMessage } from '@/lib/api/client';
import { RecoveryMessageBlock } from './RecoveryMessageBlock';
import { RecoveryOptions } from './RecoveryOptions';
import { StatusNote } from '@/components/data-table/status-note';

/**
 * Abandoned carts settings: WhatsApp messages on/off, when a cart counts as abandoned, up to three
 * messages (each with its own switch, delay and discount code; the text is Meta's approved cart
 * template), quiet hours, weekly limit and customers with a low delivery rate. Saved on the API (`carts-api.ts`);
 * coco-worker sends the messages.
 */
const WA_NEEDED = 'رسائل الاسترجاع مقفولة لأن واتساب غير مربوط. اربط رقم واتساب واختره لتأكيد الطلبات من «ربط القنوات».';

export const RecoveryMessagesCard: React.FC = () => {
  const [settingsList] = useCollection(recoverySettingsStore);
  // Sent from the official number chosen for confirmations (or the quick link while it is linked).
  const quick = whatsappReady(useWhatsApp());
  const whatsappConnected = !!useLastSeen('wa-official', () => fetchOfficialConfirm(), { areas: ['meta'], maxAge: META_AGE }).data?.channelId || quick;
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

  // Two cards, one job each (owner, 2026-12-04): the sending rules, and the messages. Each saves only its own fields.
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
  const rules = section('rules', (from, onto) => {
    const { messages: _m, ...own } = from;
    return { ...onto, ...own, messages: onto.messages };
  });
  const texts = section('messages', (from, onto) => ({ ...onto, messages: from.messages }));

  return (
    <>
      {!whatsappConnected && <ConnectFirst text={WA_NEEDED} />}
      <Card
        iconNode={<BrandTile icon={WhatsAppIcon} />}
        title="قواعد إرسال رسائل الاسترجاع"
        description="تُرسل من رقم واتساب المتجر المربوط، وتتوقف فور إكمال العميل طلبه. هنا متى تُرسل ولمن."
      >
        {loadFailed && <StatusNote tone="danger" text="تعذّر تحميل إعدادات رسائل الاسترجاع، فهي مقفولة حتى تُقرأ من الخادم. أعد فتح الصفحة للمحاولة مرة أخرى." />}
        <NeedsConnection ok={whatsappConnected && loaded}>
          <Switch
            checked={draft.enabled}
            onChange={(v) => set({ enabled: v })}
            disabled={!whatsappConnected}
            label="تشغيل الرسائل"
            description="تُرسل الرسائل المفعّلة تلقائيًا لكل سلة متروكة بحسب توقيت كل رسالة. السلات تُسجل في الجدول سواء كانت الرسائل مفعّلة أم لا."
            className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
          />

          <RecoveryOptions draft={draft} set={set} errors={errors} />
          <SectionActions section={rules} />
        </NeedsConnection>
      </Card>

      <QuietHoursCard />
      <FreeTextCard />

      <Card icon={MessageSquareText} title="رسائل الاسترجاع" description="حتى ثلاث رسائل، كل واحدة بعد السابقة، ولكل رسالة توقيتها وكود الخصم الخاص بها. نصها ثابت ومعتمد من Meta.">
        <NeedsConnection ok={whatsappConnected && loaded}>
          {draft.messages.map((m, i) => (
            <RecoveryMessageBlock key={i} index={i} message={m} onChange={(p) => setMessage(i, p)} errors={errors} disabled={!whatsappConnected} />
          ))}
          <FieldError message={errors.messages} />
          <StatusNote
            tone="info"
            text="العميل الذي يصل من إعلان «إرسال رسالة على واتساب» على فيسبوك أو إنستجرام ويراسل المتجر من هاتفه، ثم يرد عليه المتجر خلال 24 ساعة، تصله الرسائل بدون مقابل من Meta لمدة تصل إلى 7 أيام، ومنها رسائل الاسترجاع."
          />
          <SectionActions section={texts} />
        </NeedsConnection>
      </Card>
    </>
  );
};
