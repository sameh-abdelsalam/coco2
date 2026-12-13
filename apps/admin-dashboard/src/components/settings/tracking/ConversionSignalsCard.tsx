import { SectionActions } from '@/components/common/form';
import { Gauge, Radio } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Card } from '@/components/ui/card';
import { type TrackingCardProps, DEFAULT_EVENTS, EVENT_SWITCHES } from './tracking-config';

const switchBox = 'p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]';

/**
 * Choosing the high-quality order signals the platform sends later: the merchant decides which
 * orders count as proven, so the ad platforms learn from real buyers and not from every new order.
 */
export function ConversionSignalsCard({ t, set, section }: TrackingCardProps) {
  return (
    <Card icon={Gauge} title="إشارات جودة الطلبات" description="بدل تحسين الإعلان على أي طلب جديد، علّم المنصات بالطلبات التي ثبت أنها حقيقية.">
      <div className="space-y-2">
        <Switch
          checked={t.confirmedOrders}
          onChange={(on) => set({ confirmedOrders: on })}
          label="إرسال طلب مؤكد"
          description="بعد تأكيد العميل عبر واتساب أو المكالمة، ستصل إشارة مستقلة للمنصة كي تتعلم من الطلبات الجادة."
          className={switchBox}
        />
        <Switch
          checked={t.onlinePaidOrders}
          onChange={(on) => set({ onlinePaidOrders: on })}
          label="إرسال طلب مدفوع أونلاين"
          description="إشارة منفصلة للطلبات المدفوعة قبل الشحن، حتى لا تختلط بطلبات الدفع عند الاستلام."
          className={switchBox}
        />
        <Switch
          checked={!!t.deliveredOrders}
          onChange={(on) => set({ deliveredOrders: on })}
          label="إرسال طلب مُسلَّم"
          description="عندما يستلم العميل الطلب فعلًا تصل إشارة مستقلة، وهي أدق إشارة للدفع عند الاستلام."
          className={switchBox}
        />
      </div>

      {section && <SectionActions saveLabel="حفظ إشارات الجودة" section={section} />}
    </Card>
  );
}

/**
 * Its own card (owner, 2026-12-04: one job per card): turning each storefront event on or off is a
 * different job from choosing which finished orders count as a quality signal.
 */
export function StoreEventsCard({ t, set, section }: TrackingCardProps) {
  const events = t.events ?? DEFAULT_EVENTS;
  return (
    <Card icon={Radio} title="أحداث المتجر المرسلة" description="كل حدث يُرسل إلى كل المنصات المربوطة من متصفح العميل ومن المنصة. أوقف ما لا تحتاجه.">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {EVENT_SWITCHES.map(([key, label, hint]) => (
          <Switch key={key} checked={events[key]} onChange={(on) => set({ events: { ...events, [key]: on } })} label={label} description={hint} className={switchBox} />
        ))}
      </div>

      {section && <SectionActions saveLabel="حفظ أحداث المتجر" section={section} />}
    </Card>
  );
}
