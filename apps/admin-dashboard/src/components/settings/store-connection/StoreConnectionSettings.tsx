import { useCallback, useEffect, useState } from 'react';
import { PlugZap, RefreshCw } from 'lucide-react';
import { SettingsCard } from '@/components/settings/SettingsCard';
import { CopyField } from '@/components/common/CopyField';
import { Field, FieldError, addRowBtnCls, inputCls } from '@/components/common/form';
import { ConfirmDialog } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { SecretKeysCard } from '@/components/settings/store-connection/SecretKeysCard';
import { errorMessage, isApiMode } from '@/lib/api/client';
import { currentUser } from '@/lib/api/session';
import { loadStoreConnection, rotatePublicKey, saveOrigins, testStoreKey, type StoreConnection } from '@/lib/api/store-connection-api';
import { notify } from '@/lib/notify';

const btnCls = 'motion-micro motion-press h-9 px-3 inline-flex items-center gap-2 rounded-control border border-[#E6E6E6] bg-white text-[#333333] text-xs font-bold cursor-pointer disabled:opacity-60';

/**
 * Settings > ربط المتجر (storefront plan S1, owner only): the keys any store uses to reach koko,
 * the web addresses allowed to use the public key from a browser, and a test that calls the
 * storefront door with the key exactly as a store would. Saves itself through its own routes.
 */
export function StoreConnectionSettings() {
  const [conn, setConn] = useState<StoreConnection | null>(null);
  const [testing, setTesting] = useState(false);
  const [rotating, setRotating] = useState(false);
  const isOwner = currentUser()?.role === 'owner';

  const reload = useCallback(async () => {
    try {
      setConn(await loadStoreConnection());
    } catch (e) {
      notify.error('تعذّر تحميل بيانات ربط المتجر', { description: errorMessage(e) });
    }
  }, []);

  useEffect(() => {
    if (isApiMode && isOwner) void reload();
  }, [reload, isOwner]);

  if (!isApiMode || !isOwner) {
    return (
      <SettingsCard title="ربط المتجر">
        <p className="text-xs text-[#666666]">{isApiMode ? 'ربط المتجر متاح لمالك المتجر فقط.' : 'ربط المتجر يعمل عند تشغيل اللوحة على الخادم.'}</p>
      </SettingsCard>
    );
  }
  if (!conn) {
    return (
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
      <SettingsCard
        title="المفتاح العام"
        hint="يضعه المتجر في صفحاته ليعرض المنتجات ويستقبل الطلبات. آمن في المتصفح، ويعمل فقط من عناوين المتجر المسموح بها بالأسفل."
      >
        <CopyField value={conn.publicKey.display} label="المفتاح العام" />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void test()} disabled={testing} className={btnCls}>
            {testing ? <DotsSpinner /> : <PlugZap size={14} />}
            اختبار الاتصال
          </button>
          <button type="button" onClick={() => setRotating(true)} className={btnCls}>
            <RefreshCw size={14} />
            تغيير المفتاح
          </button>
        </div>
      </SettingsCard>

      <SecretKeysCard keys={conn.secretKeys} onChange={reload} />

      <OriginsCard saved={conn.origins} onSaved={(origins) => setConn({ ...conn, origins })} />

      <ConfirmDialog
        open={rotating}
        destructive
        title="تغيير المفتاح العام"
        description="يتوقف المفتاح الحالي فورًا، ويجب وضع المفتاح الجديد في المتجر وإلا توقف عن العرض واستقبال الطلبات."
        confirmLabel="تغيير المفتاح"
        doneMessage={false}
        onConfirm={() => {
          setRotating(false);
          void rotatePublicKey()
            .then(({ publicKey }) => {
              setConn({ ...conn, publicKey });
              notify.success('تم تغيير المفتاح العام', { description: 'ضع المفتاح الجديد في المتجر.' });
            })
            .catch((e) => notify.error('تعذّر تغيير المفتاح', { description: errorMessage(e) }));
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
    <SettingsCard
      title="عناوين المتجر المسموح بها"
      hint="عنوان كل موقع يستخدم المفتاح العام، مثل mystore.com. يُقبل العنوان مع www وبدونها. للتجربة على جهازك أضف localhost مع رقم المنفذ، مثل localhost:3000."
    >
      <div className="space-y-2">
        {rows.map((value, i) => (
          <div key={i} className="flex gap-2">
            <Field label={`العنوان ${i + 1}`} className="flex-1">
              <input
                value={value}
                dir="ltr"
                placeholder="mystore.com"
                onChange={(e) => setRows(rows.map((r, j) => (j === i ? e.target.value : r)))}
                className={inputCls}
              />
            </Field>
            {rows.length > 1 && (
              <button
                type="button"
                onClick={() => setRows(rows.filter((_, j) => j !== i))}
                className="motion-micro self-end h-10 px-3 rounded-control border border-rose-200 bg-white text-rose-600 text-xs font-bold cursor-pointer"
              >
                حذف
              </button>
            )}
          </div>
        ))}
        <FieldError message={error} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => setRows([...rows, ''])} disabled={rows.length >= 20} className={addRowBtnCls}>
          أضف عنوانًا
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={!dirty || saving}
          className="motion-micro motion-press h-10 px-5 inline-flex items-center gap-2 rounded-control bg-[#E60000] hover:bg-[#BD0000] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
        >
          {saving ? <DotsSpinner /> : 'حفظ العناوين'}
        </button>
      </div>
    </SettingsCard>
  );
}
