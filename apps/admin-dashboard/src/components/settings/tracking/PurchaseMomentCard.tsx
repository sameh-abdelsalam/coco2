import { SectionActions } from '@/components/common/form';
import { Clock } from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { Card } from '@/components/ui/card';
import { PLATFORM_NAME, PURCHASE_MOMENTS, type TrackingCardProps } from './tracking-config';

/** Card 2: when a purchase counts (order, confirmation, delivery) and server-side sending. */
export function PurchaseMomentCard({ t, set, section }: TrackingCardProps) {
  return (
    <Card icon={Clock} title="متى يُحتسب الشراء؟" description="في الدفع عند الاستلام تُرفض بعض الطلبات. إذا احتُسب الشراء لحظة الطلب فستتعلم الإعلانات جلب أشخاص يطلبون ثم يرفضون.">
      <div role="radiogroup" aria-label="متى يُحتسب الشراء" className="grid grid-cols-1 md:grid-cols-3 gap-2">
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
      <Switch
        checked={t.serverSide}
        onChange={(on) => set({ serverSide: on })}
        label={`الإرسال من المنصة (${PLATFORM_NAME})`}
        description={t.serverSide ? 'مفعّل: يُرسل الشراء من المنصة أيضًا، فلا يضيع مع مانعات الإعلانات.' : 'متوقف: يُرسل الشراء من متصفح العميل فقط.'}
        className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
      />

      {section && <SectionActions saveLabel="حفظ لحظة الشراء" section={section} />}
    </Card>
  );
}
