import { MoonStar } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import { SectionActions } from '@/components/common/form';
import { HourSelect } from '@/components/common/HourSelect';
import { useSettingsDraft } from '@/lib/settings-draft';
import { DEFAULT_QUIET } from '@/lib/settings-store';
import { currentUser } from '@/lib/api/session';

/**
 * The store's one quiet hours (`waMessages.quiet`): no confirm reminder and no cart message goes in
 * these hours; a due one goes when they end. The same card sits on the confirmation settings and on
 * the abandoned carts settings, both saving the same value (owner, 2026-12-17).
 */
export function QuietHoursCard() {
  const { draft, setDraft, partOf } = useSettingsDraft();
  if (currentUser()?.role !== 'owner') return null;
  const q = draft.waMessages.quiet ?? DEFAULT_QUIET;
  const set = (p: Partial<typeof q>) => setDraft((d) => ({ ...d, waMessages: { ...d.waMessages, quiet: { ...q, ...p } } }));
  return (
    <Card icon={MoonStar} title="ساعات الهدوء" description="لا يُرسل فيها تذكير التأكيد ولا رسائل السلات المتروكة، وتُرسل الرسائل المستحقة عند انتهائها.">
      <Switch
        checked={q.enabled}
        onChange={(enabled) => set({ enabled })}
        label="عدم الإرسال ليلًا"
        description="ساعات واحدة لتذكير التأكيد ورسائل السلات المتروكة."
        className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
      />
      <Collapse open={q.enabled} innerClassName="grid grid-cols-2 gap-3 max-w-sm">
        <HourSelect label="من الساعة" value={q.from} onChange={(from) => set({ from })} />
        <HourSelect label="إلى الساعة" value={q.to} onChange={(to) => set({ to })} />
      </Collapse>
      <SectionActions saveLabel="حفظ ساعات الهدوء" section={partOf('waMessages')('quiet', ['quiet'])} />
    </Card>
  );
}
