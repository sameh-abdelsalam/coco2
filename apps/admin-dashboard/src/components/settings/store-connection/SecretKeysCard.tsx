import { useRef, useState } from 'react';
import { KeyRound, TriangleAlert } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { CopyField } from '@/components/common/CopyField';
import { Field, inputCls } from '@/components/common/form';
import { ConfirmDialog } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { errorMessage } from '@/lib/api/client';
import { createSecretKey, revokeSecretKey, type StoreKey } from '@/lib/api/store-connection-api';
import { notify } from '@/lib/notify';
import { cairoFormat } from '@/lib/order-dates';

const when = (iso: string | null) => (iso ? cairoFormat({ timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)) : 'لم يُستخدم بعد');

/**
 * Secret keys for a store's own server. A new key is shown once, right here, until the owner hides
 * it; only its start is listed afterwards. Stopping a key works at once and asks first.
 */
export function SecretKeysCard({ keys, onChange }: { keys: StoreKey[]; onChange: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const [stopping, setStopping] = useState<StoreKey | null>(null);
  const creatingRef = useRef(false);

  const create = async () => {
    if (creatingRef.current || fresh) return;
    creatingRef.current = true;
    setCreating(true);
    try {
      const { secret } = await createSecretKey(name.trim());
      setFresh(secret);
      setName('');
      notify.success('تم إنشاء المفتاح السري', { description: 'انسخه الآن، فلن يظهر مرة أخرى.' });
      await onChange();
    } catch (e) {
      notify.error('تعذّر إنشاء المفتاح', { description: errorMessage(e) });
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  return (
    <Card
      icon={KeyRound}
      title="المفاتيح السرية"
      description="لخادم المتجر فقط، عندما يكون للمتجر خادم خاص به (مثل متجر مبني بلغة PHP أو Next.js). لا تضعه أبدًا في صفحات المتجر؛ يرفضه CoCo Orders إذا جاء من المتصفح."
    >
      {fresh && (
        <div className="motion-enter space-y-2 rounded-container border border-amber-300 bg-amber-50 p-3">
          <p className="flex items-center gap-2 text-xs font-bold text-amber-800">
            <TriangleAlert size={14} />
            انسخ المفتاح الآن واحفظه في خادم المتجر. لن يظهر مرة أخرى.
          </p>
          <CopyField value={fresh} label="المفتاح السري الجديد" />
          <button type="button" onClick={() => setFresh(null)} className="motion-micro text-xs font-bold text-[var(--c-brand)] cursor-pointer">
            تم النسخ، أخفِ المفتاح
          </button>
        </div>
      )}

      {keys.length > 0 && (
        <div className="rounded-container border border-[var(--c-line)] divide-y divide-[var(--c-line)] text-xs">
          {keys.map((k) => (
            <div key={k.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <KeyRound size={16} className="text-[var(--c-text-2)]" />
                <span className="font-bold text-[var(--c-text)]">{k.name || 'مفتاح سري'}</span>
                <span dir="ltr" className="font-mono text-[var(--c-muted)]">
                  {k.display}
                </span>
              </div>
              <span className="text-[var(--c-text-2)]">آخر استخدام: {when(k.lastUsedAt)}</span>
              <button
                type="button"
                onClick={() => setStopping(k)}
                className="motion-micro h-7 px-2.5 rounded-control border border-rose-300 bg-[var(--c-surface)] text-rose-700 text-[11px] font-bold cursor-pointer"
              >
                إيقاف
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <Field label="اسم المفتاح (اختياري)" hint="مثل: خادم المتجر الرئيسي" className="flex-1 min-w-0">
          <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </Field>
        <button
          type="button"
          onClick={() => void create()}
          disabled={creating || !!fresh}
          className="motion-micro motion-press h-10 px-4 inline-flex items-center gap-2 rounded-control bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)] text-sm font-bold cursor-pointer disabled:opacity-60"
        >
          {creating ? <DotsSpinner /> : 'إنشاء مفتاح سري'}
        </button>
      </div>

      <ConfirmDialog
        open={stopping !== null}
        destructive
        title={`إيقاف ${stopping?.name || 'المفتاح السري'}`}
        description="يتوقف المفتاح فورًا، ويُرفض أي طلب من خادم يستخدمه."
        confirmLabel="إيقاف المفتاح"
        doneMessage={false}
        onConfirm={() => {
          const k = stopping;
          setStopping(null);
          if (!k) return;
          void revokeSecretKey(k.id)
            .then(() => {
              notify.success('تم إيقاف المفتاح', { description: k.name || k.display });
              return onChange();
            })
            .catch((e) => notify.error('تعذّر إيقاف المفتاح', { description: errorMessage(e) }));
        }}
        onCancel={() => setStopping(null)}
      />
    </Card>
  );
}
