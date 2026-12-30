import { useCallback, useEffect, useState } from 'react';
import { Globe, Key, Link2, PlugZap, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { CopyField } from '@/components/common/CopyField';
import { Field, FieldError, FormActions, addRowBtnCls, inputCls } from '@/components/common/form';
import { ConfirmDialog } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { SecretKeysCard } from '@/components/settings/store-connection/SecretKeysCard';
import { WebhooksCard } from './WebhooksCard';
import { errorMessage } from '@/lib/api/client';
import { currentUser } from '@/lib/api/session';
import { loadStoreConnection, rotatePublicKey, saveOrigins, testStoreKey, type StoreConnection } from '@/lib/api/store-connection-api';
import { notify } from '@/lib/notify';
import { lastSeen, remember } from '@/lib/last-seen';

const btnCls =
  'motion-micro motion-press h-9 px-3 inline-flex items-center gap-2 rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-[var(--c-text)] text-xs font-bold cursor-pointer disabled:opacity-60';

/**
 * Settings > ربط المتجر (storefront plan S1, owner only): the keys any store uses to reach CoCo Orders,
 * the web addresses allowed to use the public key from a browser, and a test that calls the
 * storefront door with the key exactly as a store would. Saves itself through its own routes.
 */
export function StoreConnectionSettings() {
  const [conn, setConn] = useState<StoreConnection | null>(() => lastSeen<StoreConnection>('store-connection') ?? null);
  const [testing, setTesting] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [changing, setChanging] = useState(false);
  const [failed, setFailed] = useState('');
  const isOwner = currentUser()?.role === 'owner';

  const reload = useCallback(async () => {
    try {
      setConn(remember('store-connection', await loadStoreConnection()));
      setFailed('');
    } catch (e) {
      setFailed(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    if (isOwner) void reload();
  }, [reload, isOwner]);

  if (!isOwner) {
    return (
      <Card icon={Link2} title="ربط المتجر" description="ربط متجرك الخارجي أو تطبيقك بالمنصة لاستقبال الطلبات.">
        <p className="text-xs text-[var(--c-text-2)]">ربط المتجر متاح لمالك المتجر فقط.</p>
      </Card>
    );
  }
  if (!conn) {
    return failed ? (
      <div className="flex flex-wrap items-center justify-center gap-2 py-16">
        <p className="text-xs text-rose-700">تعذّر تحميل بيانات ربط المتجر. {failed}</p>
        <button type="button" onClick={() => void reload()} className="motion-micro text-xs font-bold text-[var(--c-brand)] cursor-pointer">
          حاول مرة أخرى
        </button>
      </div>
    ) : (
      <div className="flex justify-center py-16">
        <DotsSpinner />
      </div>
    );
  }

  const test = async () => {
    setTesting(true);
    try {
      const r = await testStoreKey(conn.publicKey.display);
      notify.success('الاتصال يعمل', { description: `المفتاح العام يفتح متجر ${r.store.name}` });
    } catch (e) {
      notify.error('فشل اختبار الاتصال', { description: errorMessage(e) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-3">
      <Card icon={Key} title="المفتاح العام" description="يضعه المتجر في صفحاته ليعرض المنتجات ويستقبل الطلبات. آمن في المتصفح، ويعمل فقط من عناوين المتجر المسموح بها بالأسفل.">
        <CopyField value={conn.publicKey.display} label="المفتاح العام" />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void test()} disabled={testing} className={btnCls}>
            {testing ? <DotsSpinner /> : <PlugZap size={14} />}
            اختبار الاتصال
          </button>
          <button type="button" onClick={() => setRotating(true)} disabled={changing} className={btnCls}>
            {changing ? <DotsSpinner /> : <RefreshCw size={14} />}
            تغيير المفتاح
          </button>
        </div>
      </Card>

      <SecretKeysCard keys={conn.secretKeys} onChange={reload} />

      <OriginsCard saved={conn.origins} onSaved={(origins) => setConn((cur) => (cur ? { ...cur, origins } : cur))} />

      <WebhooksCard />

      <ConfirmDialog
        open={rotating}
        destructive
        title="تغيير المفتاح العام"
        description="يتوقف المفتاح الحالي فورًا، ويجب وضع المفتاح الجديد في المتجر وإلا توقف عن العرض واستقبال الطلبات."
        confirmLabel="تغيير المفتاح"
        doneMessage={false}
        onConfirm={() => {
          setRotating(false);
          setChanging(true);
          void rotatePublicKey()
            .then(({ publicKey }) => {
              setConn((cur) => (cur ? { ...cur, publicKey } : cur));
              notify.success('تم تغيير المفتاح العام', { description: 'ضع المفتاح الجديد في المتجر.' });
            })
            .catch((e) => notify.error('تعذّر تغيير المفتاح', { description: errorMessage(e) }))
            .finally(() => setChanging(false));
        }}
        onCancel={() => setRotating(false)}
      />
    </div>
  );
}

/** The web addresses allowed to use the public key from a browser; edited as a list and saved together. */
function OriginsCard({ saved, onSaved }: { saved: string[]; onSaved: (origins: string[]) => void }) {
  const [rows, setRows] = useState<string[]>(saved.length ? saved : ['']);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(rows.filter((r) => r.trim())) !== JSON.stringify(saved);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const { origins } = await saveOrigins(rows);
      setRows(origins.length ? origins : ['']);
      onSaved(origins);
      notify.success('تم حفظ عناوين المتجر');
    } catch (e) {
      const msg = errorMessage(e);
      setError(msg);
      notify.error('تعذّر حفظ العناوين', { description: msg });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      icon={Globe}
      title="عناوين المتجر المسموح بها"
      description="عنوان كل موقع يستخدم المفتاح العام، مثل mystore.com. يُقبل العنوان مع www وبدونها. للتجربة على جهازك أضف localhost مع رقم المنفذ، مثل localhost:3000."
    >
      <div className="space-y-2">
        {rows.map((value, i) => (
          <div key={i} className="flex gap-2">
            <Field label={`العنوان ${i + 1}`} className="flex-1">
              <input value={value} dir="ltr" placeholder="mystore.com" onChange={(e) => setRows(rows.map((r, j) => (j === i ? e.target.value : r)))} className={inputCls} />
            </Field>
            {rows.length > 1 && (
              <button
                type="button"
                onClick={() => setRows(rows.filter((_, j) => j !== i))}
                className="motion-micro self-end h-10 px-3 rounded-control border border-rose-300 bg-[var(--c-surface)] text-rose-700 text-xs font-bold cursor-pointer"
              >
                حذف
              </button>
            )}
          </div>
        ))}
        <FieldError message={error} />
      </div>
      <button type="button" onClick={() => setRows([...rows, ''])} disabled={rows.length >= 20} className={addRowBtnCls}>
        أضف عنوانًا
      </button>
      <FormActions saveLabel="حفظ العناوين" onSave={() => void save()} disabled={!dirty} saving={saving} />
    </Card>
  );
}
