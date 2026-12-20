import { MessageSquareText } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { SectionActions } from '@/components/common/form';
import { useSettingsDraft } from '@/lib/settings-draft';
import { currentUser } from '@/lib/api/session';

/**
 * The marketing messages as free text inside the customer's 24 hours (`waMessages.freeText`, read by
 * metachannels/wasend.go): mostly the cart messages, so it sits on the abandoned carts settings.
 */
export function FreeTextCard() {
  const { draft, setDraft, partOf } = useSettingsDraft();
  if (currentUser()?.role !== 'owner') return null;
  return (
    <Card icon={MessageSquareText} title="الرسائل المجانية داخل 24 ساعة" description="توفير تكلفة رسائل التسويق للعميل الذي راسل المتجر مؤخرًا.">
      <Switch
        checked={draft.waMessages.freeText ?? true}
        onChange={(freeText) => setDraft((d) => ({ ...d, waMessages: { ...d.waMessages, freeText } }))}
        label="إرسال رسائل التسويق نصًا مجانيًا داخل 24 ساعة"
        description="إذا راسل العميل المتجر خلال آخر 24 ساعة، تُرسل رسائل السلة والأكواد نصًا عاديًا بنفس الكلام دون تكلفة رسالة تسويق."
        className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
      />
      <SectionActions saveLabel="حفظ الرسائل المجانية" section={partOf('waMessages')('free-text', ['freeText'])} />
    </Card>
  );
}
