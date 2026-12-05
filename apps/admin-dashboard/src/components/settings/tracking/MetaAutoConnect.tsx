import { Bullets } from '@/components/settings/confirmation/confirmation-parts';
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

export const primaryBtn =
  'motion-micro motion-press inline-flex items-center gap-2 rounded-control bg-[#0F9D58] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#0B5E3B] cursor-pointer disabled:opacity-60';

/**
 * «الربط المعتمد من Meta» for ads: one Facebook sign-in, then the ad account and the pixel are
 * picked from Meta's own lists. The pixel and its key fill the Meta platform below by themselves;
 * a store that does not connect keeps typing its pixel there.
 */
/**
 * Meta's automatic connect, inside Meta's row of the manual pixel card (owner 2026-12-06).
 * manualMeta: a Meta pixel typed by hand is saved; it is removed before the automatic connect.
 */
export function MetaAutoConnect({ manualMeta = false }: { manualMeta?: boolean }) {
  const [reload, setReload] = useState(0);
  const { data, error } = useLastSeen(`meta-ads:${reload}`, fetchAdsLink);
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
      ) : error || !data ? (
        <StatusNote tone="danger" text="تعذّر قراءة حالة الربط." />
      ) : !data.connected ? (
        <div className="space-y-3">
          <div className="rounded-container border border-[#C8C8C8] bg-[#F4FBF7] p-3 space-y-2">
            <span className="block text-sm font-bold text-[#333333]">الربط التلقائي من Meta</span>
            <Bullets
              items={[
                'تسجيل دخول واحد بحساب فيسبوك، ويُضبط البكسل ومفتاح الأحداث تلقائيًا دون نسخ أي معرّف.',
                'يُقرأ مصروف الحملات من Meta، فيظهر العائد الحقيقي لكل حملة في أداء الإعلانات.',
                'تُرسل الجماهير (العملاء والمشترون) والكتالوج إلى Meta لإعلانات أدق.',
                'يُطلب فيه إذن الإعلانات فقط.',
              ]}
            />
          </div>
          {manualMeta && <StatusNote tone="waiting" text="معرّف بكسل Meta مكتوب يدويًا بالأسفل. امسحه واحفظ، ثم استخدم الربط التلقائي." />}
          <button type="button" onClick={() => void connect()} disabled={opening || !data.ready || manualMeta} className={primaryBtn}>
            {opening ? <DotsSpinner className="text-white" /> : <BadgeCheck className="w-4 h-4" />}
            الربط التلقائي
          </button>
          <StatusNote
            tone="info"
            text={
              data.ready ? 'ستنتقل إلى فيسبوك لاختيار حسابك الإعلاني والموافقة، ثم تعود إلى هذه الصفحة.' : 'الربط التلقائي غير متاح حاليًا، ويمكن كتابة بكسل Meta يدويًا بالأسفل.'
            }
          />
        </div>
      ) : (
        <div className="space-y-4">
          {data.status === 'needs_reconnect' && (
            <div className="space-y-3">
              <StatusNote tone="waiting" text="انتهى الربط من جهة ميتا. أعد الربط لتعود الأحداث والتقارير." />
              <button type="button" onClick={() => void connect()} disabled={opening} className={primaryBtn}>
                {opening ? <DotsSpinner className="text-white" /> : <BadgeCheck className="w-4 h-4" />}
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
                    ? `يُقرأ الإنفاق من Meta كل 6 ساعات إلى جدول أداء الحملات. آخر قراءة: ${new Date(data.spendSyncedAt).toLocaleString('ar-EG-u-nu-latn')}.`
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
                {saving ? <DotsSpinner className="text-white" /> : <Check className="w-4 h-4" />}
                حفظ
              </button>
            )}
            <button
              type="button"
              onClick={() => setRemoving(true)}
              className="motion-micro motion-press inline-flex items-center gap-2 rounded-control border border-[#C8C8C8] px-4 py-2.5 text-sm text-[#555555] hover:border-[#A8A8A8] cursor-pointer"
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
      <p className="text-sm font-medium text-[#333333]">سعر التحويل</p>
      <StatusNote tone={rate ? 'info' : 'waiting'} text={`عملة الحساب الإعلاني ${currency}. اكتب قيمة 1 ${currency} بالجنيه ليُحسب الإنفاق في التقارير.`} />
      <div className="flex items-center gap-2">
        <input
          inputMode="decimal"
          dir="ltr"
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/[^0-9.]/g, ''))}
          className="w-full max-w-sm rounded-control border border-[#C8C8C8] px-3 py-2.5 text-sm focus:border-[#0F9D58] outline-none"
          aria-label="سعر التحويل بالجنيه"
        />
        <button type="button" onClick={() => void save()} disabled={saving || !(n > 0) || n === rate} className={primaryBtn}>
          {saving ? <DotsSpinner className="text-white" /> : <Check className="w-4 h-4" />}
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
}: {
  title: string;
  options: { id: string; label: string; hint: string; off?: boolean }[];
  value: string;
  onChange: (id: string) => void;
  empty?: string;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-[#333333]">{title}</p>
      {options.length === 0 ? (
        <StatusNote tone="waiting" text={empty ?? 'لا توجد عناصر.'} />
      ) : (
        options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            disabled={o.off}
            onClick={() => onChange(o.id)}
            className={cn(
              'motion-micro w-full flex items-center justify-between gap-3 rounded-control border px-4 py-3 text-start cursor-pointer disabled:cursor-not-allowed disabled:opacity-60',
              value === o.id ? 'border-[#0F9D58] bg-[#F4FBF7]' : 'border-[#C8C8C8] hover:border-[#A8A8A8]',
            )}
          >
            <span>
              <span className="block text-sm text-[#333333]">{o.label}</span>
              <span className="block text-xs text-[#737373]">{o.off ? 'الحساب غير نشط' : o.hint}</span>
            </span>
            {value === o.id && <Check className="w-4 h-4 text-[#0F9D58]" />}
          </button>
        ))
      )}
    </div>
  );
}
