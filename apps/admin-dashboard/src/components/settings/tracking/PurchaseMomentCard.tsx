import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { SettingsCard } from '../SettingsCard';
import { PLATFORM_NAME, PURCHASE_MOMENTS, type TrackingCardProps } from './tracking-config';

/** Card 2: when a purchase counts (order, confirmation, delivery) and server-side sending. */
export function PurchaseMomentCard({ t, set }: TrackingCardProps) {
  return (
    <SettingsCard title="متى يُحتسب الشراء؟" hint="في الدفع عند الاستلام تُرفض بعض الطلبات. إذا احتُسب الشراء لحظة الطلب فستتعلم الإعلانات جلب أشخاص يطلبون ثم يرفضون.">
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
                active ? 'bg-[#F1F2F8] border-[#C9E825]' : 'bg-white border-[#DEE0ED] hover:bg-[#FFFFFF]',
              )}
            >
              <span className={cn('block text-sm font-bold', active ? 'text-[#252943]' : 'text-[#252943]')}>{label}</span>
              <span className="block text-xs text-[#252943] mt-1">{hint}</span>
            </button>
          );
        })}
      </div>
      <Switch
        checked={t.serverSide}
        onChange={(on) => set({ serverSide: on })}
        label={`الإرسال من المنصة (${PLATFORM_NAME})`}
        description={t.serverSide ? 'مفعّل: يُرسل الشراء من الخادم أيضًا، فلا يضيع مع مانعات الإعلانات.' : 'متوقف: يُرسل الشراء من متصفح العميل فقط.'}
        className="p-3 rounded-container bg-[#FFFFFF] border border-[#DEE0ED]"
      />
    </SettingsCard>
  );
}
