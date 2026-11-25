import { Field } from '@/components/common/form';
import { CopyField } from '@/components/common/CopyField';
import { SettingsCard } from '../SettingsCard';

/** Card 9: fixed catalog feed links for dynamic ads (Meta and TikTok CSV, Google Merchant XML). */
export function ProductFeedCard({ storeLink }: { storeLink: string }) {
  const feedBase = `https://${storeLink || 'store.com'}/feeds`;
  const feeds = [
    ['ميتا وتيك توك (CSV)', `${feedBase}/products.csv`],
    ['جوجل ميرشانت (XML)', `${feedBase}/google.xml`],
  ];
  return (
    <SettingsCard title="كتالوج المنتجات للإعلانات الديناميكية" hint="رابط ثابت بكل منتجات متجرك بسعرها وتوفرها، ويتحدّث تلقائيًا. تقرؤه ميتا وتيك توك وجوجل ميرشانت كجدول مجدول.">
      <div className="space-y-2">
        {feeds.map(([label, url]) => (
          <Field key={label} label={label}>
            <CopyField value={url} label={label} />
          </Field>
        ))}
      </div>
    </SettingsCard>
  );
}
