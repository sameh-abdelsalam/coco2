import { Clock, Server } from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { StatusNote } from '@/components/data-table/status-note';
import { SettingsStep } from '@/components/common/SettingsSteps';
import { PLATFORM_NAME, PURCHASE_MOMENTS, type TrackingStepProps } from './tracking-config';

/** Sending from the platform's server, not only from the buyer's browser. */
export function ServerSendingStep({ t, was, set, section, locked }: TrackingStepProps) {
  return (
    <SettingsStep
      id="sending"
      icon={Server}
      title="الإرسال من المنصة"
      description="هل تُرسل الأحداث من المنصة أيضًا، أم من متصفح العميل فقط؟"
      value={was.serverSide ? 'يعمل' : 'متوقف'}
      example="عميل يستخدم مانع إعلانات: لا يستطيع متصفحه إبلاغ منصة الإعلانات بالشراء، فتبلغها كوكو أوردرز بدلًا منه."
      affects="كل ما يصل إلى منصات الإعلانات. عند الإيقاف لا تُرسل إشارات الطلبات، ولا يُحتسب الشراء إلا لحظة الطلب."
      section={section}
      locked={locked}
    >
      <Switch
        checked={t.serverSide}
        onChange={(on) => set({ serverSide: on })}
        label={`إرسال الأحداث من ${PLATFORM_NAME}`}
        description="يلزم حفظ رمز الوصول لكل منصة من «ربط القنوات»."
      />
      {!t.serverSide && was.purchaseAt !== 'ordered' && (
        <StatusNote tone="danger" text="الشراء يُحتسب بعد الطلب، فلن يصل أي شراء إلى المنصات أثناء الإيقاف. اختر «لحظة الطلب» من «وقت احتساب الشراء» أولًا." />
      )}
    </SettingsStep>
  );
}

/** When a purchase counts: at the order, its confirmation or its delivery. */
export function PurchaseMomentCard({ t, was, set, section, locked }: TrackingStepProps) {
  return (
    <SettingsStep
      id="moment"
      icon={Clock}
      title="وقت احتساب الشراء"
      description="متى يُقال لمنصة الإعلانات إن الإعلان جاء بعملية شراء؟"
      value={PURCHASE_MOMENTS.find(([id]) => id === was.purchaseAt)?.[1] ?? ''}
      example="وصل 100 طلب ورفض العملاء استلام 30 منها: إذا كان الاحتساب عند التسليم تُحتسب 70 عملية شراء فقط، وإذا كان لحظة الطلب تُحتسب 100."
      affects="تقارير الشراء في منصات الإعلانات، ونوع العملاء الذين تبحث عنهم إعلاناتك."
      section={section}
      locked={locked}
    >
      <div role="radiogroup" aria-label="وقت احتساب الشراء" className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {PURCHASE_MOMENTS.map(([id, label, hint]) => {
          const active = t.purchaseAt === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => set({ purchaseAt: id })}
              className={cn(
                'motion-micro text-right p-3 rounded-container border cursor-pointer',
                active ? 'bg-[var(--c-brand-soft)] border-[var(--c-brand)]' : 'bg-[var(--c-surface)] border-[var(--c-line)] hover:bg-[var(--c-surface-2)]',
              )}
            >
              <span className={cn('block text-sm font-bold', active ? 'text-[var(--c-brand)]' : 'text-[var(--c-text)]')}>{label}</span>
              <span className="block text-xs text-[var(--c-text-2)] mt-1">{hint}</span>
            </button>
          );
        })}
      </div>
      {!was.serverSide && t.purchaseAt !== 'ordered' && <StatusNote tone="danger" text="«الإرسال من المنصة» متوقف، فلن يُحتسب أي شراء بهذا الاختيار. شغّله أولًا." />}
    </SettingsStep>
  );
}
