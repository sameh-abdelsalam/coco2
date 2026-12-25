import { HandCoins } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { SettingsStep } from '@/components/common/SettingsSteps';
import { useSettingsDraft } from '@/lib/settings-draft';
import { currentUser } from '@/lib/api/session';

/**
 * The marketing messages as free text inside the customer's 24 hours (`waMessages.freeText`, read by
 * metachannels/wasend.go): mostly the cart messages, so it sits on the abandoned carts settings.
 */
export function FreeTextCard() {
  const { saved, draft, setDraft, partOf } = useSettingsDraft();
  if (currentUser()?.role !== 'owner') return null;
  return (
    <SettingsStep
      id="free"
      icon={HandCoins}
      title="توفير تكلفة الرسائل"
      description="هل تُرسل رسائل التسويق نصًا مجانيًا للعميل الذي راسل المتجر مؤخرًا؟"
      value={(saved.waMessages.freeText ?? true) ? 'يعمل' : 'متوقف'}
      example="عميل سأل عن المقاس على واتساب الساعة 3 PM ثم ترك سلته: تصله رسالة السلة نصًا عاديًا دون تكلفة رسالة تسويق."
      affects="رسائل السلة وأكواد الخصم للعميل الذي راسل المتجر خلال آخر 24 ساعة، بنفس الكلام."
      section={partOf('waMessages')('free-text', ['freeText'])}
    >
      <Switch
        checked={draft.waMessages.freeText ?? true}
        onChange={(freeText) => setDraft((d) => ({ ...d, waMessages: { ...d.waMessages, freeText } }))}
        label="إرسال رسائل التسويق نصًا مجانيًا داخل 24 ساعة"
        className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
      />
    </SettingsStep>
  );
}
