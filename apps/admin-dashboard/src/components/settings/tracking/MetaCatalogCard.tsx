import { useState } from 'react';
import { META_AGE } from '@/lib/api/inbox-api';
import { Check, PackageSearch, Unlink } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { StatusNote } from '@/components/data-table/status-note';
import { chooseCatalog, fetchCatalogLink, unlinkCatalog } from '@/lib/api/inbox-api';
import { errorMessage } from '@/lib/api/client';
import { ConnectFirst } from '@/components/common/NeedsConnection';
import { useLastSeen } from '@/lib/last-seen';
import { useMetaAdsNeed } from '@/lib/needs';
import { notify } from '@/lib/notify';
import { OptionList, primaryBtn } from './MetaAutoConnect';

const NEW = 'new';

/**
 * The store's products in a Meta catalog (plan K1): the merchant picks a catalog of the business or
 * a new one, and Meta reads the store's product feed every hour. It needs a chosen ad account.
 */
export function MetaCatalogCard() {
  const [reload, setReload] = useState(0);
  const { data, error } = useLastSeen('meta-catalog', fetchCatalogLink, { areas: ['meta'], again: reload, maxAge: META_AGE });
  const [choice, setChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const need = useMetaAdsNeed('إرسال المنتجات إلى كتالوج Meta');

  const chosen = choice ?? data?.catalogId ?? '';

  const run = async (job: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await job();
      notify.success(done);
      setChoice(null);
      setReload((n) => n + 1);
    } catch (e) {
      notify.error('تعذّر تنفيذ الطلب', { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card icon={PackageSearch} title="كتالوج المنتجات في Meta" description="منتجات المتجر في كتالوج Meta لإعلانات الكتالوج ومتجر فيسبوك وإنستجرام.">
      {need ? (
        <ConnectFirst {...need} />
      ) : !data && !error ? (
        <div className="flex justify-center py-6">
          <DotsSpinner />
        </div>
      ) : !data ? (
        <StatusNote tone="danger" text="تعذّر قراءة حالة الكتالوج." />
      ) : (
        <div className="space-y-4">
          <OptionList
            title="الكتالوج"
            options={[
              ...data.catalogs.map((c) => ({ id: c.id, label: c.name, hint: c.id })),
              { id: NEW, label: 'كتالوج جديد باسم المتجر', hint: 'ينشأ في النشاط التجاري المالك للحساب الإعلاني' },
            ]}
            value={chosen}
            disabled={busy}
            onChange={setChoice}
          />
          <StatusNote
            tone={data.catalogId ? 'success' : 'info'}
            text={
              data.catalogId
                ? `المنتجات مربوطة بكتالوج «${data.catalogName || data.catalogId}»، وتقرأ Meta الأسعار والمخزون والصور من المتجر كل ساعة.`
                : 'بعد الحفظ تقرأ Meta منتجات المتجر فورًا ثم كل ساعة، فتتغير الأسعار والمخزون في الكتالوج وحدها.'
            }
          />
          <div className="flex items-center justify-between gap-2 flex-row-reverse">
            <button
              type="button"
              disabled={busy || !chosen || chosen === data.catalogId}
              onClick={() => void run(() => chooseCatalog(chosen === NEW ? '' : chosen), 'تم ربط الكتالوج.')}
              className={primaryBtn}
            >
              {busy ? <DotsSpinner /> : <Check className="w-4 h-4" />}
              حفظ
            </button>
            {data.catalogId && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(unlinkCatalog, 'تم إيقاف تحديث الكتالوج.')}
                className="motion-micro motion-press inline-flex items-center gap-2 rounded-control border border-[var(--c-line)] px-4 py-2.5 text-sm text-[var(--c-text-2)] hover:border-[var(--c-line-strong)] cursor-pointer"
              >
                <Unlink className="w-4 h-4" />
                إيقاف التحديث
              </button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
