import { Gauge, Radio } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { SettingsStep } from '@/components/common/SettingsSteps';
import { type TrackingStepProps, DEFAULT_EVENTS, EVENT_SWITCHES } from './tracking-config';

const switchBox = 'p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]';
const SIGNALS = [
  ['confirmedOrders', 'طلب مؤكد', 'بعد تأكيد العميل عبر واتساب أو المكالمة.'],
  ['onlinePaidOrders', 'طلب مدفوع مقدمًا', 'بعد وصول المبلغ كاملًا قبل الشحن.'],
  ['deliveredOrders', 'طلب مُسلَّم', 'بعد استلام العميل للطلب. أدق إشارة للدفع عند الاستلام.'],
] as const;

/** Extra signals of orders that proved real, so the ad platforms learn from real buyers. */
export function ConversionSignalsCard({ t, was, set, section, locked }: TrackingStepProps) {
  return (
    <SettingsStep
      id="signals"
      icon={Gauge}
      title="إشارات الطلبات الحقيقية"
      description="ما الذي يُرسل إلى منصات الإعلانات بعد الطلب نفسه؟"
      value={`${SIGNALS.filter(([key]) => was[key]).length} من ${SIGNALS.length} تعمل`}
      example="عميل أكد طلبه على واتساب: تعرف منصة الإعلانات أن الطلب مؤكد، فيمكن عرض الإعلان لمن يشبهون هذا العميل."
      affects="منصات الإعلانات المربوطة فقط، وتحتاج إلى تشغيل «الإرسال من المنصة». الطلب نفسه لا يتغير."
      section={section}
      locked={locked}
    >
      <div className="space-y-2">
        {SIGNALS.map(([key, label, hint]) => (
          <Switch key={key} checked={!!t[key]} onChange={(on) => set({ [key]: on })} label={label} description={hint} className={switchBox} />
        ))}
      </div>
    </SettingsStep>
  );
}

/** Each storefront event, on or off. */
export function StoreEventsCard({ t, was, set, section, locked }: TrackingStepProps) {
  const events = t.events ?? DEFAULT_EVENTS;
  const saved = was.events ?? DEFAULT_EVENTS;
  return (
    <SettingsStep
      id="events"
      icon={Radio}
      title="أحداث المتجر"
      description="أي خطوات العميل داخل المتجر تُرسل إلى منصات الإعلانات؟"
      value={`${EVENT_SWITCHES.filter(([key]) => saved[key]).length} من ${EVENT_SWITCHES.length} تعمل`}
      example="عميل أضاف منتجًا إلى السلة ولم يطلب: تعرف منصة الإعلانات ذلك، فيمكن عرض إعلان المنتج له مرة أخرى."
      affects="ما تعرفه منصات الإعلانات عن زوار المتجر. الشراء لا يتوقف من هنا."
      section={section}
      locked={locked}
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {EVENT_SWITCHES.map(([key, label, hint]) => (
          <Switch key={key} checked={events[key]} onChange={(on) => set({ events: { ...events, [key]: on } })} label={label} description={hint} className={switchBox} />
        ))}
      </div>
    </SettingsStep>
  );
}
