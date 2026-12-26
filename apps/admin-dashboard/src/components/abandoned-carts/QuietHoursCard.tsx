import { MoonStar } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import { SettingsStep } from '@/components/common/SettingsSteps';
import { HourSelect, hourLabel } from '@/components/common/HourSelect';
import { useSettingsDraft } from '@/lib/settings-draft';
import { DEFAULT_QUIET } from '@/lib/settings-store';
import { currentUser } from '@/lib/api/session';

/**
 * The store's one quiet hours (`waMessages.quiet`): no cart message and no confirm reminder goes in
 * these hours; a due one goes when they end. It affects the cart messages most, so it sits here only
 * (owner, 2026-12-25); the confirm reminder's step says where it is.
 */
export function QuietHoursCard() {
  const { saved, draft, setDraft, partOf } = useSettingsDraft();
  if (currentUser()?.role !== 'owner') return null;
  const q = draft.waMessages.quiet ?? DEFAULT_QUIET;
  const was = saved.waMessages.quiet ?? DEFAULT_QUIET;
  const set = (p: Partial<typeof q>) => setDraft((d) => ({ ...d, waMessages: { ...d.waMessages, quiet: { ...q, ...p } } }));
  return (
    <SettingsStep
      id="quiet"
      icon={MoonStar}
      title="ساعات الهدوء"
      description="في أي ساعات لا تُرسل رسائل للعميل؟"
      value={was.enabled ? `من ${hourLabel(was.from)} إلى ${hourLabel(was.to)}` : 'متوقفة'}
      example="إذا كانت ساعات الهدوء من 11 PM إلى 9 AM: رسالة موعدها 2 AM تنتظر وتُرسل الساعة 9 AM."
      affects="رسائل السلات المتروكة وتذكير تأكيد الطلب. رسالة تأكيد الطلب نفسها تُرسل في أي وقت."
      section={partOf('waMessages')('quiet', ['quiet'])}
    >
      <Switch
        checked={q.enabled}
        onChange={(enabled) => set({ enabled })}
        label="عدم الإرسال في ساعات الهدوء"
        className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
      />
      <Collapse open={q.enabled} innerClassName="grid grid-cols-2 gap-3 max-w-sm">
        <HourSelect label="من الساعة" value={q.from} onChange={(from) => set({ from })} />
        <HourSelect label="إلى الساعة" value={q.to} onChange={(to) => set({ to })} />
      </Collapse>
    </SettingsStep>
  );
}
