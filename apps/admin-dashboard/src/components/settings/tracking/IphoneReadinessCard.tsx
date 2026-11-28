import { Smartphone } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { StatusPill } from '@/components/common/StatusPill';
import { SettingsCard } from '../SettingsCard';
import type { TrackingCardProps } from './tracking-config';

const switchBox = 'p-3 rounded-container bg-[#F7F6FF] border border-[#E6E6E6]';

/**
 * Card 8: iPhone readiness reminders (domain verification and event priority in Meta).
 * Both steps happen in the merchant's Meta account; the switches only track them.
 */
export function IphoneReadinessCard({ t, set, storeLink }: TrackingCardProps & { storeLink: string }) {
  return (
    <SettingsCard
      title="جاهزية الآيفون"
      hint="بدون هاتين الخطوتين تُفلتر أحداث من يدخلون من الآيفون أو تنقص، فتتعلم الإعلانات على بيانات ناقصة."
      aside={<StatusPill ok={t.domainVerified && t.eventsPrioritized} okText="جاهز" badText="غير جاهز" />}
    >
      <div className="space-y-2">
        <Switch
          checked={t.domainVerified}
          onChange={(on) => set({ domainVerified: on })}
          label="1. توثيق النطاق في ميتا"
          description={`من مدير الأعمال: الإعدادات ثم أمان العلامة التجارية ثم النطاقات، وأضف ${storeLink || 'رابط متجرك'}. فعّله هنا بعد التوثيق.`}
          className={switchBox}
        />
        <Switch
          checked={t.eventsPrioritized}
          onChange={(on) => set({ eventsPrioritized: on })}
          label="2. ترتيب الأحداث حسب الأولوية"
          description="من مدير الأحداث: قياس الأحداث المجمّع، واجعل الشراء أول حدث. فعّله هنا بعد الضبط."
          className={switchBox}
        />
      </div>
      <p className="flex items-center gap-1.5 text-[12.5px] text-[#737373]">
        <Smartphone className="w-3.5 h-3.5" />
        الخطوتان تتمّان في حسابك على ميتا، وهذه المفاتيح للتذكير ومتابعة الجاهزية فقط.
      </p>
    </SettingsCard>
  );
}
