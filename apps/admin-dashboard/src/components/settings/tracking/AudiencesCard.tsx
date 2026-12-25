import { countWords } from '@/lib/count-words';
import { todayISO } from '@/lib/order-dates';
import { useLastSeen } from '@/lib/last-seen';
import { useEffect, useState } from 'react';
import { Download, Users } from 'lucide-react';
import { exportToCsv } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';
import { fetchCustomersOfTab, fetchCustomersPage, type Customer } from '@/lib/customers-store';
import { latinDigits } from '@/lib/csv';
import { Card } from '@/components/ui/card';

/** Downloads customers in the column names Meta expects for a custom audience (phone in international form). */
const downloadAudience = (list: Customer[], name: string) =>
  exportToCsv(
    list,
    [
      { header: 'phone', value: (c) => audiencePhone(c.phone) },
      { header: 'fn', value: (c) => c.name.split(' ')[0] ?? '' },
      { header: 'ct', value: (c) => c.governorate },
      { header: 'country', value: () => 'EG' },
    ],
    name,
  );

/** Each audience is a set of the customers list's tabs (the server's tiers, customer_rating). */
const AUDIENCES = [
  { name: 'من يستلمون طلباتهم', hint: 'العملاء الموثوقون والجيدون. استخدمه كجمهور مشابه.', tabs: ['trusted', 'average'], file: 'audience-receivers' },
  { name: 'من يرفضون الاستلام', hint: 'العملاء بتقييم خطر أو خطر جدًا أو محظور. استبعده من إعلاناتك.', tabs: ['risky', 'critical', 'blocked'], file: 'audience-refusers' },
  { name: 'كل العملاء', hint: 'كل من طلب من متجرك.', tabs: ['all'], file: 'audience-all' },
];

/**
 * Card 5: ready audiences to download. The counts come from the customers list's tab counters, and
 * the customers themselves are read from the server only when a file is downloaded.
 */
export function AudiencesCard() {
  // undefined while loading, null when the counters failed: the download still works, without a count.
  const seen = useLastSeen('customer-counts', () => fetchCustomersPage('limit=1').then((r) => r.tabCounts), { areas: ['customers'] });
  const counts: Record<string, number> | null | undefined = seen.data ?? (seen.error ? null : undefined);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    if (seen.error) notify.error('تعذّر تحميل عدد العملاء', { description: seen.error });
  }, [seen.error]);

  const download = async (a: (typeof AUDIENCES)[number]) => {
    setBusy(a.file);
    try {
      const lists = await Promise.all(a.tabs.map(fetchCustomersOfTab));
      downloadAudience(lists.flat(), `${a.file}-${todayISO()}`);
    } catch (e) {
      notify.error('تعذّر تنزيل الجمهور', { description: errorMessage(e) });
    } finally {
      setBusy('');
    }
  };

  return (
    <Card
      icon={Users}
      title="جماهير جاهزة للإعلانات"
      description="نزّل القائمة وارفعها في ميتا كجمهور مخصص (Custom Audience). أقوى استخدام: استبعاد من يرفضون، وجمهور مشابه لمن يستلمون."
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {AUDIENCES.map((a) => {
          const count = counts == null ? counts : a.tabs.reduce((s, tab) => s + (counts[tab] ?? 0), 0);
          return (
            <div key={a.name} className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3 space-y-2">
              <span className="block text-sm font-bold text-[var(--c-text)] pb-1.5 border-b border-[var(--c-brand)]/30">{a.name}</span>
              <span className="block text-[11px] text-[var(--c-muted)]">{a.hint}</span>
              <button
                type="button"
                onClick={() => void download(a)}
                disabled={count === undefined || count === 0 || busy !== ''}
                className="motion-micro motion-press w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-control border border-[var(--c-brand)] text-[var(--c-brand)] bg-[var(--c-surface)] hover:bg-[var(--c-brand-soft)] text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busy === a.file || count === undefined ? <DotsSpinner /> : <Download className="w-3.5 h-3.5" />}
                {count == null ? 'تنزيل' : `تنزيل (${countWords(count, 'customer')})`}
              </button>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** A customer phone in the international form Meta expects, however it was stored. */
export function audiencePhone(phone: string): string {
  const digits = latinDigits(phone)
    .replace(/\D/g, '')
    .replace(/^0020/, '')
    .replace(/^20(?=1\d{9}$)/, '')
    .replace(/^0/, '');
  return digits ? `20${digits}` : '';
}
