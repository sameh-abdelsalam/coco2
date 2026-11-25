import type { FullOrder } from '@/types';
import { formatMoney } from '@/lib/money';
import { SettingsCard } from '../SettingsCard';
import { PLATFORMS, type TrackingCardProps } from './tracking-config';

/** Shows the performance table structure now; confirmation metrics populate after storefront attribution exists. */
export function CampaignPerformanceCard({ t, orders }: TrackingCardProps & { orders: FullOrder[] }) {
  return (
    <SettingsCard title="أداء الحملات" hint="ستقارن هنا الإنفاق بالطلبات المؤكدة، وليس بمجرد الطلبات التي قد تُلغى لاحقًا.">
      <div className="rounded-container border border-[#C5CED9] overflow-hidden">
        <div className="grid grid-cols-[1.1fr_repeat(4,minmax(0,1fr))] gap-1 bg-[#F1F4F7] px-2 py-2 text-center text-[10px] font-bold text-[#526174] border-b border-[#AAB6C5]">
          <span>المنصة</span><span>الطلبات</span><span>المؤكد</span><span>الإنفاق</span><span>تكلفة المؤكد</span>
        </div>
        {PLATFORMS.map((platform) => {
          const platformOrders = orders.filter((order) => order.source === platform.source);
          const spend = t.spend[platform.key];
          return (
            <div key={platform.key} className="grid grid-cols-[1.1fr_repeat(4,minmax(0,1fr))] gap-1 items-center px-2 py-2.5 text-center text-xs border-b border-[#E1E7EE] last:border-b-0">
              <span className="flex items-center justify-center gap-1 font-bold text-[#17212F]">{platform.icon}<span className="hidden md:inline">{platform.name.split(' ')[0]}</span></span>
              <span className="font-bold">{platformOrders.length}</span>
              <span className="text-[#68778A]">قريبًا</span>
              <span className="font-bold">{spend ? formatMoney(spend) : '-'}</span>
              <span className="font-bold text-[#007E33]">قريبًا</span>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-[#68778A]">سيُحسب «المؤكد» وتكلفته تلقائيًا فور تشغيل المتجر وحفظ تأكيد كل طلب. يمكنك إدخال الإنفاق يدويًا الآن من بطاقة العائد أدناه.</p>
    </SettingsCard>
  );
}
