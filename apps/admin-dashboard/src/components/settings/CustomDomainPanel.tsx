import { useState } from 'react';
import { CheckCircle2, Clock, Globe2, RefreshCw, Trash2, TriangleAlert } from 'lucide-react';
import { cn } from 'cn';
import { Field, FieldError, inputCls } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ConfirmDialog } from '@/components/data-table';
import { CopyField } from '@/components/common/CopyField';
import { notify } from '@/lib/notify';
import { removeStoreDomain, saveStoreDomain, type DnsRecord, type DomainStatus, type StoreDomain } from '@/lib/api/domain-api';
import { cairoFormat } from '@/lib/order-dates';

/** How each status reads, with its color and icon. */
export const DOMAIN_STATUS: Record<DomainStatus, { label: string; tone: string; icon: typeof Clock }> = {
  pending: { label: 'في انتظار سجل DNS', tone: 'text-amber-700 bg-amber-50 border-amber-200', icon: Clock },
  issuing: { label: 'جارٍ إصدار شهادة الأمان', tone: 'text-amber-700 bg-amber-50 border-amber-200', icon: Clock },
  ready: { label: 'جاهز للنقل', tone: 'text-[var(--c-brand)] bg-[var(--c-brand-soft)] border-[var(--c-line)]', icon: CheckCircle2 },
  active: { label: 'يعمل', tone: 'text-[var(--c-brand)] bg-[var(--c-brand-soft)] border-[var(--c-line)]', icon: CheckCircle2 },
  failed: { label: 'لم ينجح بعد', tone: 'text-rose-700 bg-rose-50 border-rose-200', icon: TriangleAlert },
};

const when = (iso?: string) => (iso ? cairoFormat({ timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '');

/** example.com or example.com.eg: a registered domain itself, so www can be added (as `apexLabels` on the server). */
export const isBareDomain = (d: string) => /^[^.]+\.([^.]+|(com|net|org|co|edu|gov|info|biz|name|sci)\.[a-z]{2})$/.test(d);

/** DNS records to add, each with its value to copy. */
const Records = ({ title, records }: { title: string; records: DnsRecord[] }) => (
  <div className="space-y-2">
    <span className="block text-[var(--c-text)] pb-1.5 border-b border-[var(--c-brand)]/30">{title}</span>
    {records.map((r) => (
      <div key={`${r.type}-${r.name}-${r.value}`} className="grid grid-cols-3 gap-2 text-center" dir="ltr">
        <div>
          <span className="block text-[11px] text-[var(--c-text-2)]">Type</span>
          <span className="block font-mono text-[var(--c-text)]">{r.type}</span>
        </div>
        <div>
          <span className="block text-[11px] text-[var(--c-text-2)]">Name</span>
          <span className="block font-mono text-[var(--c-text)] break-all">{r.name}</span>
        </div>
        <CopyField value={r.value} label="Value" />
      </div>
    ))}
  </div>
);

/**
 * The store's own domain inside Settings > الدومين الخاص (custom domains, 2026-11-28): the merchant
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

  const bare = isBareDomain(value.trim());
  const save = async () => {
    if (!value.trim()) return setError('اكتب الدومين.');
    setSaving(true);
    const res = await saveStoreDomain(value, bare && withWww);
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return void notify.error('تعذّر حفظ الدومين', { description: res.error });
    }
    setError('');
    setDomain(res.data!);
    setValue(res.data!.domain);
    notify.success('تم حفظ الدومين', { description: 'أضف سجل DNS الموضح، وسيُفعَّل الدومين تلقائيًا.' });
  };

  // Saving the same domain again asks the server to check its records now.
  const check = async () => {
    if (!domain) return;
    setSaving(true);
    const res = await saveStoreDomain(domain.domain, domain.withWww);
    setSaving(false);
    if (res.error) return void notify.error('تعذّر بدء الفحص', { description: res.error });
    setDomain(res.data!);
    notify.success('بدأ فحص السجل', { description: 'تتحدث الحالة هنا تلقائيًا بعد الفحص.' });
  };

  const status = domain ? (DOMAIN_STATUS[domain.status] ?? DOMAIN_STATUS.pending) : undefined;
  const StatusIcon = status?.icon;
  return (
    <div className="space-y-3">
      <Field
        label="الدومين"
        hint="اكتب الدومين دون https، مثل shop.example.com أو example.com. بعد الحفظ يظهر سجل DNS الذي تضيفه عند مزوّد الدومين، ثم تُصدر شهادة الأمان تلقائيًا، وتنتقل روابط المتجر القديمة إلى الدومين بتحويل دائم (301)."
      >
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={value}
            onChange={(e) => (setValue(e.target.value.toLowerCase().trim()), setError(''))}
            disabled={saving}
            dir="ltr"
            placeholder="shop.example.com"
            className={cn(inputCls, 'text-right font-mono')}
          />
          {/* Small and beside the address (owner, 2027-01-02). */}
          {bare && <Switch disabled={saving} checked={withWww} onChange={setWithWww} label="مع www" className="shrink-0" />}
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || (!!domain && value === domain.domain && withWww === domain.withWww)}
            className="motion-micro motion-press px-5 py-2 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] text-sm hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
          >
            {saving && <DotsSpinner />}
            {domain ? 'حفظ الدومين' : 'ربط الدومين'}
          </button>
        </div>
        <FieldError message={error} />
      </Field>

      {domain && status && StatusIcon && (
        <div className="motion-enter rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[var(--c-text)]" dir="ltr">
              <Globe2 className="w-4 h-4 text-[var(--c-brand)]" />
              {domain.domain}
            </span>
            <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-badge border text-[11px]', status.tone)}>
              <StatusIcon className="w-3.5 h-3.5" />
              {status.label}
            </span>
          </div>
          {domain.message && <p className="text-[var(--c-text-2)] leading-relaxed">{domain.message}</p>}
          {domain.status === 'active' ? (
            <p className="text-[var(--c-text-2)]">
              متجرك يفتح الآن على https://{domain.domain}. تُجدَّد شهادة الأمان تلقائيًا{domain.certExpiresAt ? `، وتنتهي الحالية في ${when(domain.certExpiresAt)}` : ''}. كل روابط
              المتجر القديمة تنتقل تلقائيًا إلى نفس الصفحة على الدومين الجديد بتحويل دائم (301)، فيحتفظ المتجر بترتيبه في جوجل.
            </p>
          ) : (
            <>
              {/* A domain with a working website: first the certificate by TXT, then the move. */}
              {domain.verify?.length ? (
                <>
                  <Records title="الخطوة 1: أضف سجل التحقق، وموقعك الحالي يظل يعمل كما هو" records={domain.verify} />
                  <p className="text-[var(--c-text-2)] leading-relaxed">
                    الخطوة 2: بعد أن تصبح الحالة «جاهز للنقل» يظهر هنا السجل الذي ينقل الدومين إلى متجرك. إذا كان موقعك يبيع الآن فلا تغيّر سجل الدومين قبلها.
                  </p>
                  <Records title="الدومين جديد ولا يعمل عليه موقع؟ أضف هذا السجل مباشرة دون الخطوة 1" records={domain.dns} />
                </>
              ) : (
                <Records
                  title={domain.status === 'ready' ? 'الخطوة 2: غيّر سجل الدومين إلى هذا السجل لينتقل العملاء إلى متجرك' : 'أضف هذا السجل في لوحة الدومين لدى شركة الدومين'}
                  records={domain.dns}
                />
              )}
              {domain.status === 'ready' && (
                <p className="text-[var(--c-text-2)] leading-relaxed">
                  أضف روابط موقعك السابق في «النقل من متجر سابق» قبل النقل، واترك موقعك السابق يعمل يومين بعده، فقد يصل إليه بعض العملاء حتى ينتشر التغيير.
                </p>
              )}
              <button
                type="button"
                onClick={() => void check()}
                disabled={saving}
                className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? <DotsSpinner className="text-[var(--c-brand)]" /> : <RefreshCw className="w-3.5 h-3.5" />}
                افحص الآن
              </button>
              <p className="text-[11px] text-[var(--c-muted)]">
                يُفحص السجل تلقائيًا كل دقائق، وبعد ظهوره تُصدر شهادة الأمان وحدها. آخر فحص: {when(domain.checkedAt) || 'لم يتم بعد'}. يبقى رابط المتجر الأساسي يعمل حتى يعمل الدومين،
                ثم تنتقل روابطه القديمة إلى الدومين بتحويل دائم يحفظ ترتيب المتجر في جوجل.
              </p>
            </>
          )}
          <button
            type="button"
            onClick={() => setConfirmRemove(true)}
            className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control border border-rose-300 bg-[var(--c-surface)] text-rose-700 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            فصل الدومين
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmRemove}
        destructive
        title="فصل الدومين عن المتجر"
        description={<>لن يفتح المتجر على {domain?.domain} بعد الآن، ويعود رابط المتجر الأساسي ليفتح المتجر مباشرة دون تحويل.</>}
        confirmLabel="فصل الدومين"
        onConfirm={async () => {
          // Closed first, so a second click while the server answers cannot send it twice.
          setConfirmRemove(false);
          const failed = await removeStoreDomain();
          if (failed) return void notify.error('تعذّر فصل الدومين', { description: failed });
          setDomain(null);
          setValue('');
          notify.success('تم فصل الدومين عن المتجر');
        }}
        onCancel={() => setConfirmRemove(false)}
      />
    </div>
  );
}
