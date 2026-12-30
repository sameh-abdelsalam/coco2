import { Bullets } from '@/components/settings/confirmation/confirmation-parts';
import { META_AGE } from '@/lib/api/inbox-api';
import { useState } from 'react';
import { BadgeCheck, Check, Unlink } from 'lucide-react';
import { cn } from 'cn';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { StatusNote } from '@/components/data-table/status-note';
import { ConfirmDialog } from '@/components/data-table/dialogs';
import { chooseAds, fetchAdsLink, fetchConnectUrl, removeAdsLink, setAdsRate } from '@/lib/api/inbox-api';
import { loadSettings } from '@/lib/api/settings-api';
import { errorMessage } from '@/lib/api/client';
import { useLastSeen } from '@/lib/last-seen';
import { notify } from '@/lib/notify';
import { formatCairoTime } from '@/lib/order-dates';

export const primaryBtn =
  'motion-micro motion-press inline-flex items-center gap-2 rounded-control bg-[var(--c-brand)] px-4 py-2.5 text-sm font-bold text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-60';

/**
 * «الربط المعتمد من Meta» for ads: one Facebook sign-in, then the ad account and the pixel are
 * picked from Meta's own lists. The pixel and its key fill the Meta platform below by themselves;
 * a store that does not connect keeps typing its pixel there.
 */
/**
 * Meta's automatic connect, inside Meta's row of the manual pixel card (owner 2026-12-06).
 */
export function MetaAutoConnect() {
  const [reload, setReload] = useState(0);
  const { data, error } = useLastSeen('meta-ads', fetchAdsLink, { areas: ['meta'], again: reload, maxAge: META_AGE });
  const [opening, setOpening] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [account, setAccount] = useState<string | null>(null);
  const [pixel, setPixel] = useState<string | null>(null);

  const connect = async () => {
    setOpening(true);
    try {
      window.location.assign(await fetchConnectUrl('ads'));
    } catch (e) {
      notify.error('تعذّر فتح صفحة الربط', { description: errorMessage(e) });
      setOpening(false);
    }
  };

  const chosenAccount = account ?? data?.adAccountId ?? '';
  const chosenPixel = pixel ?? data?.pixelId ?? '';

  const save = async () => {
    setSaving(true);
    try {
      await chooseAds(chosenAccount, chosenPixel);
      await loadSettings();
      notify.success('تم حفظ الحساب الإعلاني والبكسل.');
      setAccount(null);
      setPixel(null);
      setReload((n) => n + 1);
    } catch (e) {
      notify.error('تعذّر الحفظ', { description: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    try {
      await removeAdsLink();
      await loadSettings();
      notify.success('تم إلغاء ربط الإعلانات.');
      setReload((n) => n + 1);
    } catch (e) {
      notify.error('تعذّر إلغاء الربط', { description: errorMessage(e) });
    }
  };

  return (
    <div className="space-y-3">
      {!data && !error ? (
        <div className="flex justify-center py-6">
          <DotsSpinner />
        </div>
      ) : !data ? (
        <StatusNote tone="danger" text="تعذّر قراءة حالة الربط." />
      ) : !data.connected ? (
        <div className="space-y-3">
          <div className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3 space-y-2">
            <span className="block text-sm font-bold text-[var(--c-text)]">ربط حساب الإعلانات من Meta</span>
            <Bullets
              items={[
                'تسجيل دخول واحد بحساب فيسبوك، ويُضبط البكسل ومفتاح الأحداث دون نسخ أي معرّف.',
                'يُقرأ مصروف الحملات من Meta، فيظهر العائد الحقيقي لكل حملة في أداء الإعلانات.',
                'تُرسل الجماهير (العملاء والمشترون) والكتالوج إلى Meta لإعلانات أدق.',
                'يُطلب فيه إذن الإعلانات فقط.',
              ]}
            />
          </div>
          <button type="button" onClick={() => void connect()} disabled={opening || !data.ready} className={primaryBtn}>
            {opening ? <DotsSpinner /> : <BadgeCheck className="w-4 h-4" />}
            ربط حساب الإعلانات
          </button>
          <StatusNote tone="info" text={data.ready ? 'ستنتقل إلى فيسبوك لاختيار حسابك الإعلاني والموافقة، ثم تعود إلى هذه الصفحة.' : 'الربط غير متاح حاليًا.'} />
        </div>
      ) : (
        <div className="space-y-4">
          {data.status === 'needs_reconnect' && (
            <div className="space-y-3">
              <StatusNote tone="waiting" text="انتهى الربط من جهة ميتا. أعد الربط لتعود الأحداث والتقارير." />
              <button type="button" onClick={() => void connect()} disabled={opening} className={primaryBtn}>
                {opening ? <DotsSpinner /> : <BadgeCheck className="w-4 h-4" />}
                إعادة الربط
              </button>
            </div>
          )}
          {data.status === 'connected' && (
            <>
              <OptionList
                title="الحساب الإعلاني"
                options={data.accounts.map((a) => ({ id: a.id, label: a.name, hint: `${a.id.replace('act_', '')} - ${a.currency}`, off: a.account_status !== 1 }))}
                value={chosenAccount}
                disabled={saving}
                onChange={(id) => {
                  setAccount(id);
                  setPixel('');
                }}
              />
              {chosenAccount === data.adAccountId && (
                <OptionList
                  title="البكسل"
                  options={data.pixels.map((p) => ({ id: p.id, label: p.name, hint: p.id }))}
                  value={chosenPixel}
                  disabled={saving}
                  onChange={setPixel}
                  empty="لا يوجد بكسل في هذا الحساب الإعلاني. أنشئ بكسل من مدير الأحداث في ميتا ثم أعد فتح هذه الصفحة."
                />
              )}
              {chosenAccount !== data.adAccountId && <StatusNote tone="info" text="احفظ الحساب الإعلاني أولًا، ثم اختر البكسل." />}
              {chosenAccount === data.adAccountId && data.currency && data.currency !== 'EGP' && (
                <RateField currency={data.currency} rate={data.fxRate ?? 0} onSaved={() => setReload((n) => n + 1)} />
              )}
              <StatusNote
                tone="info"
                text={
                  data.spendSyncedAt
                    ? `يُقرأ الإنفاق من Meta كل 6 ساعات إلى جدول أداء الحملات. آخر قراءة: ${formatCairoTime(data.spendSyncedAt)}.`
                    : 'يُقرأ الإنفاق من Meta كل 6 ساعات إلى جدول أداء الحملات، وتظهر أول قراءة خلال ساعات.'
                }
              />
            </>
          )}
          <div className="flex items-center justify-between gap-2 flex-row-reverse">
            {data.status === 'connected' && (
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving || !chosenAccount || (chosenAccount === data.adAccountId && chosenPixel === (data.pixelId ?? ''))}
                className={primaryBtn}
              >
                {saving ? <DotsSpinner /> : <Check className="w-4 h-4" />}
                حفظ
              </button>
            )}
            <button
              type="button"
              onClick={() => setRemoving(true)}
              className="motion-micro motion-press inline-flex items-center gap-2 rounded-control border border-[var(--c-line)] px-4 py-2.5 text-sm text-[var(--c-text-2)] hover:border-[var(--c-line-strong)] cursor-pointer"
            >
              <Unlink className="w-4 h-4" />
              إلغاء الربط
            </button>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={removing}
        title="إلغاء ربط الإعلانات"
        description="يتوقف إرسال الأحداث بالبكسل المربوط، ويبقى أي بكسل أضيف يدويًا كما هو."
        confirmLabel="إلغاء الربط"
        destructive
        doneMessage={false}
        onConfirm={() => {
          setRemoving(false);
          void remove();
        }}
        onCancel={() => setRemoving(false)}
      />
    </div>
  );
}

/** A non-EGP ad account: spend counts in the report only once the merchant sets the EGP rate. */
function RateField({ currency, rate, onSaved }: { currency: string; rate: number; onSaved: () => void }) {
  const [value, setValue] = useState(rate ? String(rate) : '');
  const [saving, setSaving] = useState(false);
  const n = Number(value);
  const save = async () => {
    setSaving(true);
    try {
      await setAdsRate(n);
      notify.success('تم حفظ سعر التحويل.');
      onSaved();
    } catch (e) {
      notify.error('تعذّر حفظ سعر التحويل', { description: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-[var(--c-text)]">سعر التحويل</p>
      <StatusNote tone={rate ? 'info' : 'waiting'} text={`عملة الحساب الإعلاني ${currency}. اكتب قيمة 1 ${currency} بالجنيه ليُحسب الإنفاق في التقارير.`} />
      <div className="flex items-center gap-2">
        <input
          inputMode="decimal"
          dir="ltr"
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/[^0-9.]/g, ''))}
          className="w-full max-w-sm rounded-control border border-[var(--c-line)] px-3 py-2.5 text-sm focus:border-[var(--c-brand)] outline-none"
          aria-label="سعر التحويل بالجنيه"
        />
        <button type="button" onClick={() => void save()} disabled={saving || !(n > 0) || n === rate} className={primaryBtn}>
          {saving ? <DotsSpinner /> : <Check className="w-4 h-4" />}
          حفظ
        </button>
      </div>
    </div>
  );
}

export function OptionList({
  title,
  options,
  value,
  onChange,
  empty,
  disabled,
}: {
  title: string;
  options: { id: string; label: string; hint: string; off?: boolean }[];
  value: string;
  onChange: (id: string) => void;
  empty?: string;
  /** While the choice is being saved, so a later press is not lost with the answer. */
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-[var(--c-text)]">{title}</p>
      {options.length === 0 ? (
        <StatusNote tone="waiting" text={empty ?? 'لا توجد عناصر.'} />
      ) : (
        options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            disabled={o.off || disabled}
            onClick={() => onChange(o.id)}
            className={cn(
              'motion-micro w-full flex items-center justify-between gap-3 rounded-control border px-4 py-3 text-start cursor-pointer disabled:cursor-not-allowed disabled:opacity-60',
              value === o.id ? 'border-[var(--c-brand)] bg-[var(--c-surface-2)]' : 'border-[var(--c-line)] hover:border-[var(--c-line-strong)]',
            )}
          >
            <span>
              <span className="block text-sm text-[var(--c-text)]">{o.label}</span>
              <span className="block text-xs text-[var(--c-muted)]">{o.off ? 'الحساب غير نشط' : o.hint}</span>
            </span>
            {value === o.id && <Check className="w-4 h-4 text-[var(--c-brand)]" />}
          </button>
        ))
      )}
    </div>
  );
}
