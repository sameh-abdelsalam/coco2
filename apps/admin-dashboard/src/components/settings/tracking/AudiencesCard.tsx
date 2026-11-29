import { Download } from 'lucide-react';
import { exportToCsv } from '@/components/data-table';
import type { Customer } from '@/lib/customers-store';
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

/** Card 5: ready audiences to download: trusted and good customers, risky and critical ones (the server's tiers), and all. */
export function AudiencesCard({ customers }: { customers: Customer[] }) {
  const tier = (c: Customer) => c.rating?.tier ?? 'new';
  const receivers = customers.filter((c) => tier(c) === 'trusted' || tier(c) === 'good');
  const refusers = customers.filter((c) => ['risky', 'critical', 'blocked'].includes(tier(c)));
  const audiences = [
    { name: 'من يستلمون طلباتهم', hint: 'العملاء الموثوقون والجيدون. استخدمه كجمهور مشابه.', list: receivers, file: 'audience-receivers' },
    { name: 'من يرفضون الاستلام', hint: 'العملاء بتقييم خطر أو خطر جدًا أو محظور. استبعده من إعلاناتك.', list: refusers, file: 'audience-refusers' },
    { name: 'كل العملاء', hint: 'كل من طلب من متجرك.', list: customers, file: 'audience-all' },
  ];

  return (
    <SettingsCard title="جماهير جاهزة للإعلانات" hint="نزّل القائمة وارفعها في ميتا كجمهور مخصص (Custom Audience). أقوى استخدام: استبعاد من يرفضون، وجمهور مشابه لمن يستلمون.">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {audiences.map((a) => (
          <div key={a.name} className="rounded-container border border-[#C8C8C8] bg-[#F4FBF7] p-3 space-y-2">
            <span className="block text-sm font-bold text-[#333333] pb-1.5 border-b border-[#0F9D58]/30">{a.name}</span>
            <span className="block text-[11px] text-[#737373]">{a.hint}</span>
            <button
              type="button"
              onClick={() => downloadAudience(a.list, `${a.file}-${new Date().toISOString().slice(0, 10)}`)}
              disabled={a.list.length === 0}
              className="motion-micro motion-press w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-control border border-[#0F9D58] text-[#0B5E3B] bg-white hover:bg-[#EAF7F0] text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
