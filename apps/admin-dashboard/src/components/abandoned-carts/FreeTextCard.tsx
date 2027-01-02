import { HandCoins } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { StatusNote } from '@/components/data-table/status-note';
import { SettingsStep } from '@/components/common/SettingsSteps';
import { useSettingsDraft } from '@/lib/settings-draft';
import { useWhatsAppNeed } from '@/lib/needs';

/**
 * The marketing messages as free text inside the customer's 24 hours (`waMessages.freeText`, read by
 * metachannels/wasend.go): mostly the cart messages, so it sits on the abandoned carts settings.
 */
export function FreeTextCard() {
  const { draft, setDraft, partOf } = useSettingsDraft();
  const need = useWhatsAppNeed('إرسال رسائل التسويق');
  return (
    <SettingsStep
      id="free"
      icon={HandCoins}
      title="توفير تكلفة الرسائل"
      description="هل تُرسل رسائل التسويق نصًا مجانيًا للعميل الذي راسل المتجر مؤخرًا؟"
      example="عميل سأل عن المقاس على واتساب الساعة 3 PM ثم ترك سلته: تصله رسالة السلة نصًا عاديًا دون تكلفة رسالة تسويق."
      affects="رسائل السلة وأكواد الخصم للعميل الذي راسل المتجر خلال آخر 24 ساعة، بنفس الكلام."
      section={partOf('waMessages')('free-text', ['freeText'])}
      need={need}
    >
      <Switch
        checked={draft.waMessages.freeText ?? true}
        onChange={(freeText) => setDraft((d) => ({ ...d, waMessages: { ...d.waMessages, freeText } }))}
        label="إرسال رسائل التسويق نصًا مجانيًا داخل 24 ساعة"
        className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
      />
      <StatusNote
        tone="info"
        text="العميل الذي يصل من إعلان «إرسال رسالة على واتساب» على فيسبوك أو إنستجرام ويراسل المتجر من هاتفه، ثم يرد عليه المتجر خلال 24 ساعة، تصله الرسائل بدون مقابل من Meta لمدة تصل إلى 7 أيام."
      />
    </SettingsStep>
  );
}
