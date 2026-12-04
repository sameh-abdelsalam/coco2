import { useState } from 'react';
import { Link, Link2 } from 'lucide-react';
import { cn } from 'cn';
import { Field, inputCls } from '@/components/common/form';
import { CopyField } from '@/components/common/CopyField';
import { latinDigits } from '@/lib/csv';
import { ShortLinks } from './ShortLinks';
import { Card } from '@/components/ui/card';

const UTM_SOURCES = [
  ['facebook', 'فيسبوك'],
  ['instagram', 'إنستجرام'],
  ['tiktok', 'تيك توك'],
  ['google', 'جوجل'],
  ['snapchat', 'سناب شات'],
  ['whatsapp', 'واتساب'],
];
const UTM_MEDIUMS = [
  ['paid_social', 'إعلان ممول على السوشيال'],
  ['cpc', 'إعلان بحث (بالنقرة)'],
  ['influencer', 'مؤثر'],
  ['organic', 'منشور غير ممول'],
  ['message', 'رسالة'],
];
const PLATFORM_TEMPLATES = [
  ['facebook', 'paid_social', 'إعلان ميتا'],
  ['tiktok', 'paid_social', 'إعلان تيك توك'],
  ['google', 'cpc', 'إعلان بحث جوجل'],
  ['snapchat', 'paid_social', 'إعلان سناب شات'],
] as const;

/** Lower-case campaign name, Arabic digits as English, anything but Latin letters, digits and Arabic turned into underscores. */
const campaignSlugOf = (name: string) =>
  latinDigits(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9؀-ۿ]+/g, '_')
    .replace(/^_|_$/g, '');

/** Card 7: builds a store link with UTM source, medium and campaign, ready to copy into an ad. */
export function CampaignLinkCard({ storeLink }: { storeLink: string }) {
  const [utmSource, setUtmSource] = useState('facebook');
  const [utmMedium, setUtmMedium] = useState('paid_social');
  const [campaign, setCampaign] = useState('');
  const [content, setContent] = useState('');
  const [term, setTerm] = useState('');
  const slug = campaignSlugOf(campaign);
  const params = new URLSearchParams({
    utm_source: utmSource,
    utm_medium: utmMedium,
    utm_campaign: slug || 'campaign',
  });
  if (content.trim()) params.set('utm_content', campaignSlugOf(content));
  if (term.trim()) params.set('utm_term', campaignSlugOf(term));
  const link = `https://${storeLink || 'store.com'}/?${params.toString()}`;

  return (
    <Card
      icon={Link}
      title="مولّد روابط الحملات"
      description="اختر المصدر ونوع الإعلان واسم الحملة، وانسخ الرابط لتضعه في الإعلان. تظهر الطلبات القادمة منه في تقرير المصادر باسم الحملة."
    >
      <div className="flex flex-wrap gap-2">
        {PLATFORM_TEMPLATES.map(([source, medium, label]) => (
          <button
            key={source}
            type="button"
            onClick={() => {
              setUtmSource(source);
              setUtmMedium(medium);
            }}
            className="motion-micro rounded-badge border border-[#A8A8A8] bg-white px-2.5 py-1.5 text-xs font-bold text-[#333333] hover:bg-[#EAF7F0] hover:text-[#0B5E3B] cursor-pointer"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Field label="المصدر">
          <select value={utmSource} onChange={(e) => setUtmSource(e.target.value)} className={cn(inputCls, 'cursor-pointer')}>
            {UTM_SOURCES.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="نوع الإعلان">
          <select value={utmMedium} onChange={(e) => setUtmMedium(e.target.value)} className={cn(inputCls, 'cursor-pointer')}>
            {UTM_MEDIUMS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="اسم الحملة">
          <input value={campaign} onChange={(e) => setCampaign(e.target.value)} placeholder="summer_sale" className={inputCls} />
        </Field>
        <Field label="اسم الإعلان أو المحتوى (اختياري)">
          <input value={content} onChange={(e) => setContent(e.target.value)} placeholder="video_1" className={inputCls} />
        </Field>
        <Field label="الكلمة أو الجمهور (اختياري)">
          <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="women_cairo" className={inputCls} />
        </Field>
      </div>
      <div className="flex items-center gap-2 text-xs text-[#555555]">
        <Link2 className="w-4 h-4 text-[#0F9D58]" />
        الرابط الجاهز:
      </div>
      <CopyField value={link} label="رابط الحملة" />
      <ShortLinks name={campaign} url={link} platform={{ facebook: 'meta', instagram: 'meta', tiktok: 'tiktok', google: 'google', snapchat: 'snapchat' }[utmSource] ?? ''} />
    </Card>
  );
}
