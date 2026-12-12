import { useState } from 'react';
import { CheckCircle2, Clock, Globe2, Trash2, TriangleAlert } from 'lucide-react';
import { cn } from 'cn';
import { Field, FieldError, inputCls } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ConfirmDialog } from '@/components/data-table';
import { CopyField } from '@/components/common/CopyField';
import { notify } from '@/lib/notify';
import { removeStoreDomain, saveStoreDomain, type DomainStatus, type StoreDomain } from '@/lib/api/domain-api';

/** How each status reads, with its color and icon. */
export const DOMAIN_STATUS: Record<DomainStatus, { label: string; tone: string; icon: typeof Clock }> = {
  pending: { label: 'في انتظار سجل DNS', tone: 'text-amber-700 bg-amber-50 border-amber-200', icon: Clock },
  issuing: { label: 'جارٍ إصدار شهادة الأمان', tone: 'text-amber-700 bg-amber-50 border-amber-200', icon: Clock },
  active: { label: 'يعمل', tone: 'text-[#15803D] bg-[#DCFCE7] border-[#BBF7D0]', icon: CheckCircle2 },
  failed: { label: 'لم ينجح بعد', tone: 'text-rose-700 bg-rose-50 border-rose-200', icon: TriangleAlert },
};

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }) : '');

/**
 * The store's own domain inside Settings > إعدادات المتجر (custom domains, 2026-11-28): the merchant
 * writes the domain, adds the DNS record shown, and the platform does the rest by itself (DNS
 * check, free certificate, renewal). Saved through its own route, not the page's save button.
 */
export function CustomDomainPanel({ domain, setDomain }: { domain: StoreDomain | null | undefined; setDomain: (d: StoreDomain | null) => void }) {
  const [value, setValue] = useState(domain?.domain ?? '');
  const [withWww, setWithWww] = useState(domain?.withWww ?? true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  // The domain is read after the panel mounts: once it arrives (or changes), the field shows it.
  // Keyed on its name and www choice, so the status re-read every 20 seconds keeps what is typed.
  const domainKey = domain === undefined ? undefined : `${domain?.domain ?? ''}|${domain?.withWww ?? true}`;
  const [seenKey, setSeenKey] = useState(domainKey);
  if (domainKey !== seenKey) {
    setSeenKey(domainKey);
    if (domain !== undefined) {
      setValue(domain?.domain ?? '');
      setWithWww(domain?.withWww ?? true);
    }
  }

  if (domain === undefined)
    return (
      <div className="flex justify-center py-4">
        <DotsSpinner />
      </div>
    );

  const bare = value.trim().split('.').length === 2;
  const save = async () => {
    if (!value.trim()) return setError('اكتب النطاق.');
    setSaving(true);
    const res = await saveStoreDomain(value, bare && withWww);
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return void notify.error('تعذّر حفظ النطاق', { description: res.error });
    }
    setError('');
    setDomain(res.data!);
    setValue(res.data!.domain);
    notify.success('تم حفظ النطاق', { description: 'أضف سجل DNS الموضح، وسيُفعَّل النطاق تلقائيًا.' });
  };

  const status = domain ? (DOMAIN_STATUS[domain.status] ?? DOMAIN_STATUS.pending) : undefined;
  const StatusIcon = status?.icon;
  return (
    <div className="space-y-3">
      <Field
        label="النطاق"
        hint="اكتب النطاق دون https، مثل shop.example.com أو example.com. بعد الحفظ يظهر سجل DNS الذي تضيفه عند مزوّد النطاق، ثم تُصدر شهادة الأمان تلقائيًا، وتنتقل روابط المتجر القديمة إلى النطاق بتحويل دائم (301)."
      >
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={value}
            onChange={(e) => (setValue(e.target.value.toLowerCase().trim()), setError(''))}
            dir="ltr"
            placeholder="shop.example.com"
            className={cn(inputCls, 'text-right font-mono max-w-md')}
          />
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || (!!domain && value === domain.domain && withWww === domain.withWww)}
            className="motion-micro motion-press px-5 py-2 rounded-control bg-[#0F9D58] text-white text-sm hover:bg-[#0B5E3B] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
          >
            {saving && <DotsSpinner className="text-white" />}
            {domain ? 'حفظ النطاق' : 'ربط النطاق'}
          </button>
        </div>
        <FieldError message={error} />
      </Field>
      {bare && <Switch checked={withWww} onChange={setWithWww} label="يفتح المتجر أيضًا مع www" description={`مثل www.${value.trim() || 'example.com'}`} />}

      {domain && status && StatusIcon && (
        <div className="motion-enter rounded-container border border-[#C8C8C8] bg-[#F4FBF7] p-3 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[#333333]" dir="ltr">
              <Globe2 className="w-4 h-4 text-[#0F9D58]" />
              {domain.domain}
            </span>
            <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-badge border text-[11px]', status.tone)}>
              <StatusIcon className="w-3.5 h-3.5" />
              {status.label}
            </span>
          </div>
          {domain.message && <p className="text-[#555555] leading-relaxed">{domain.message}</p>}
          {domain.status === 'active' ? (
            <p className="text-[#555555]">
              متجرك يفتح الآن على https://{domain.domain}. تُجدَّد شهادة الأمان تلقائيًا{domain.certExpiresAt ? `، وتنتهي الحالية في ${when(domain.certExpiresAt)}` : ''}. كل روابط
              المتجر القديمة تنتقل تلقائيًا إلى نفس الصفحة على النطاق الجديد بتحويل دائم (301)، فيحتفظ المتجر بترتيبه في جوجل.
            </p>
          ) : (
            <>
              <span className="block text-[#333333] pb-1.5 border-b border-[#0F9D58]/30">أضف هذا السجل في لوحة النطاق لدى شركة النطاق</span>
              <div className="space-y-2">
                {domain.dns.map((r) => (
                  <div key={`${r.type}-${r.name}-${r.value}`} className="grid grid-cols-3 gap-2 text-center" dir="ltr">
                    <div>
                      <span className="block text-[11px] text-[#555555]">Type</span>
                      <span className="block font-mono text-[#333333]">{r.type}</span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[#555555]">Name</span>
                      <span className="block font-mono text-[#333333]">{r.name}</span>
                    </div>
                    <CopyField value={r.value} label="Value" />
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[#737373]">
                يُفحص السجل تلقائيًا كل دقائق، وبعد ظهوره تُصدر شهادة الأمان وحدها. آخر فحص: {when(domain.checkedAt) || 'لم يتم بعد'}. يبقى رابط المتجر الأساسي يعمل حتى يعمل النطاق،
                ثم تنتقل روابطه القديمة إلى النطاق بتحويل دائم يحفظ ترتيب المتجر في جوجل.
              </p>
            </>
          )}
          <button
            type="button"
            onClick={() => setConfirmRemove(true)}
            className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control border border-rose-300 bg-white text-rose-700 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            فصل النطاق
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmRemove}
        destructive
        title="فصل النطاق عن المتجر"
        description={<>لن يفتح المتجر على {domain?.domain} بعد الآن، ويعود رابط المتجر الأساسي ليفتح المتجر مباشرة دون تحويل.</>}
        confirmLabel="فصل النطاق"
        onConfirm={async () => {
          // Closed first, so a second click while the server answers cannot send it twice.
          setConfirmRemove(false);
          const failed = await removeStoreDomain();
          if (failed) return void notify.error('تعذّر فصل النطاق', { description: failed });
          setDomain(null);
          setValue('');
          notify.success('تم فصل النطاق عن المتجر');
        }}
        onCancel={() => setConfirmRemove(false)}
      />
    </div>
  );
}
