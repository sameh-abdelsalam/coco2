import { BookOpen } from 'lucide-react';
import { Field } from '@/components/common/form';
import { CopyField } from '@/components/common/CopyField';
import { feedUrl } from '@/lib/api/ads-api';
import { Card } from '@/components/ui/card';

/** Card 9: fixed catalog feed links for dynamic ads (Meta and TikTok CSV, Google Merchant XML). */
export function ProductFeedCard({ storeLink }: { storeLink: string }) {
  // One feed in the Google Merchant format, which Meta, TikTok, Google and Snapchat catalogs all read.
  const feeds = [['رابط كتالوج المنتجات (ميتا، تيك توك، جوجل ميرشانت، سناب شات)', feedUrl(storeLink)]];
  return (
    <Card
      icon={BookOpen}
      title="كتالوج المنتجات للإعلانات الديناميكية"
      description="رابط ثابت بكل منتجات متجرك بسعرها وتوفرها، ويتحدّث تلقائيًا. تقرؤه ميتا وتيك توك وجوجل ميرشانت كجدول مجدول."
    >
      <div className="space-y-2">
        {feeds.map(([label, url]) => (
          <Field key={label} label={label}>
            <CopyField value={url} label={label} />
          </Field>
        ))}
      </div>
    </Card>
  );
}
