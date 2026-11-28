import { Switch } from '@/components/ui/switch';
import { SettingsCard } from '../SettingsCard';
import { type TrackingCardProps } from './tracking-config';

/** Lets the merchant choose the high-quality order signals the platform will send later. */
export function ConversionSignalsCard({ t, set }: TrackingCardProps) {
  return (
    <SettingsCard title="إشارات جودة الطلبات" hint="بدل تحسين الإعلان على أي طلب جديد، علّم المنصات بالطلبات التي ثبت أنها حقيقية.">
      <div className="space-y-2">
        <Switch
          checked={t.confirmedOrders}
          onChange={(on) => set({ confirmedOrders: on })}
          label="إرسال طلب مؤكد"
          description="بعد تأكيد العميل عبر واتساب أو المكالمة، ستصل إشارة مستقلة للمنصة كي تتعلم من الطلبات الجادة."
          className="p-3 rounded-container bg-[#F4FBF7] border border-[#C8C8C8]"
        />
        <Switch
          checked={t.onlinePaidOrders}
          onChange={(on) => set({ onlinePaidOrders: on })}
          label="إرسال طلب مدفوع أونلاين"
          description="إشارة منفصلة للطلبات المدفوعة قبل الشحن، حتى لا تختلط بطلبات الدفع عند الاستلام."
          className="p-3 rounded-container bg-[#F4FBF7] border border-[#C8C8C8]"
        />
      </div>
    </SettingsCard>
  );
}
