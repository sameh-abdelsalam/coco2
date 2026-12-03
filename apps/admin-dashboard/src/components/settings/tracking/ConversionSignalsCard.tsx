import { Switch } from '@/components/ui/switch';
import { SettingsCard } from '../SettingsCard';
import { type TrackingCardProps, DEFAULT_EVENTS, EVENT_SWITCHES } from './tracking-config';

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
          className="p-3 rounded-container bg-[#FFFFFF] border border-[#D4D4D4]"
        />
        <Switch
          checked={t.onlinePaidOrders}
          onChange={(on) => set({ onlinePaidOrders: on })}
          label="إرسال طلب مدفوع أونلاين"
          description="إشارة منفصلة للطلبات المدفوعة قبل الشحن، حتى لا تختلط بطلبات الدفع عند الاستلام."
          className="p-3 rounded-container bg-[#FFFFFF] border border-[#D4D4D4]"
        />
        <Switch
          checked={!!t.deliveredOrders}
          onChange={(on) => set({ deliveredOrders: on })}
          label="إرسال طلب مُسلَّم"
          description="عندما يستلم العميل الطلب فعلًا تصل إشارة مستقلة، وهي أدق إشارة للدفع عند الاستلام."
          className="p-3 rounded-container bg-[#FFFFFF] border border-[#D4D4D4]"
        />
      </div>
      <div className="space-y-2 pt-1">
        <h3 className="text-xs font-bold text-[#000000]">أحداث المتجر المرسلة</h3>
        <p className="text-[11px] text-[#000000]">كل حدث يُرسل إلى كل المنصات المربوطة من المتصفح ومن الخادم. أوقف ما لا تحتاجه.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {EVENT_SWITCHES.map(([key, label, hint]) => {
            const events = t.events ?? DEFAULT_EVENTS;
            return (
              <Switch
                key={key}
                checked={events[key]}
                onChange={(on) => set({ events: { ...events, [key]: on } })}
                label={label}
                description={hint}
                className="p-3 rounded-container bg-[#FFFFFF] border border-[#D4D4D4]"
              />
            );
          })}
        </div>
      </div>
    </SettingsCard>
  );
}
