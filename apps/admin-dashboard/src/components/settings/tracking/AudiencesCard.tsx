import { Download } from 'lucide-react';
import { exportToCsv } from '@/components/data-table';
import { deliveryRateOf, type Customer } from '@/lib/customers-store';
import { SettingsCard } from '../SettingsCard';

/** Downloads customers in the column names Meta expects for a custom audience (phone in international form). */
const downloadAudience = (list: Customer[], name: string) =>
  exportToCsv(
    list,
    [
      { header: 'phone', value: (c) => c.phone.replace(/\D/g, '').replace(/^0/, '20') },
      { header: 'fn', value: (c) => c.name.split(' ')[0] ?? '' },
      { header: 'ct', value: (c) => c.governorate },
      { header: 'country', value: () => 'EG' },
    ],
    name,
  );

/** Card 5: ready audiences to download: customers who receive (90%+), who refuse (under 75%), and all. */
export function AudiencesCard({ customers }: { customers: Customer[] }) {
  const receivers = customers.filter((c) => c.deliveredOrders > 0 && deliveryRateOf(c) >= 90);
  const refusers = customers.filter((c) => c.refusedOrders > 0 && deliveryRateOf(c) < 75);
  const audiences = [
    { name: 'من يستلمون طلباتهم', hint: 'نسبة استلام 90% فأكثر. استخدمه كجمهور مشابه.', list: receivers, file: 'audience-receivers' },
    { name: 'من يرفضون الاستلام', hint: 'نسبة استلام أقل من 75%. استبعده من إعلاناتك.', list: refusers, file: 'audience-refusers' },
    { name: 'كل العملاء', hint: 'كل من طلب من متجرك.', list: customers, file: 'audience-all' },
  ];

  return (
    <SettingsCard title="جماهير جاهزة للإعلانات" hint="نزّل القائمة وارفعها في ميتا كجمهور مخصص (Custom Audience). أقوى استخدام: استبعاد من يرفضون، وجمهور مشابه لمن يستلمون.">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {audiences.map((a) => (
          <div key={a.name} className="rounded-container border border-[#E6E6E6] bg-[#FAF7FF] p-3 space-y-2">
            <span className="block text-sm font-bold text-[#333333] pb-1.5 border-b border-[#5B21D9]/30">{a.name}</span>
            <span className="block text-[12.5px] text-[#737373]">{a.hint}</span>
            <button
              type="button"
              onClick={() => downloadAudience(a.list, `${a.file}-${new Date().toISOString().slice(0, 10)}`)}
              disabled={a.list.length === 0}
              className="motion-micro motion-press w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-control border border-[#5B21D9] text-[#4A12B8] bg-white hover:bg-[#F3EEFF] text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" />
              تنزيل ({a.list.length} عميل)
            </button>
          </div>
        ))}
      </div>
    </SettingsCard>
  );
}
