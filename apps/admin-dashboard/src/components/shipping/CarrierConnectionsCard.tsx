import { useEffect, useState } from 'react';
import { useRead } from '@/lib/last-seen';
import { FileUp, Link2, Truck, Unlink } from 'lucide-react';
import { ImportDialog } from '@/components/common/ImportDialog';
import { statementImportSpec } from './statement-import';
import { Card } from '@/components/ui/card';
import { Field, inputCls, type FieldErrors } from '@/components/common/form';
import { Chips } from '@/components/common/form';
import { ConfirmDialog } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { StatusPill } from '@/components/common/StatusPill';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';

interface CarrierField {
  key: string;
  label: string;
  secret: boolean;
  help?: string;
}
interface Carrier {
  id: string;
  name: string;
  capabilities: { cancel: boolean; cancelNote?: string; webhooks: boolean; labels: boolean; credentialField: CarrierField[] | null };
  /** Whether the company has a separate test account (Aramex, Mylerz). */
  testEnv: boolean;
  connections: { environment: 'test' | 'prod'; status: 'ok' | 'reconnect_required' }[];
}

const ENVS = [
  { id: 'prod', label: 'التشغيل' },
  { id: 'test', label: 'التجربة' },
];

/**
 * Shipping companies connected with the merchant's own account (fixes plan step 16). Lists only
 * the companies whose integration really works on the server; with none yet the card is hidden.
 * Credentials are sent once and never read back.
 */
export function CarrierConnectionsCard() {
  const [open, setOpen] = useState<string | null>(null);
  const [env, setEnv] = useState<'prod' | 'test'>('prod');
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; name: string; environment: string } | null>(null);
  // The company whose statement is being imported; kept while the window closes so it never changes.
  const [statementFor, setStatementFor] = useState<{ id: string; name: string; open: boolean } | null>(null);

  // Carrier links change only from this dashboard, except a link the company itself ends: read again after a while.
  // A member without access sees no card (an empty list); any other failure is said, never shown as "no companies".
  const seen = useRead(
    'carriers',
    () =>
      api<{ data: Carrier[] }>('GET', '/admin/carriers')
        .then((r) => r.data ?? [])
        .catch((e) => (e instanceof ApiError && e.status === 403 ? [] : Promise.reject(e))),
    { areas: ['carriers'], maxAge: 5 * 60_000 },
  );
  const list = seen.data;
  const reload = seen.reload;
  useEffect(() => {
    if (seen.error) notify.error('تعذّر تحميل شركات الشحن المربوطة', { description: seen.error });
  }, [seen.error]);

  if (!list || list.length === 0) return null;

  // Opening a form starts empty: credentials typed for one company or account never carry to another.
  const openForm = (c: Carrier, environment: 'prod' | 'test') => {
    setValues({});
    setErrors({});
    setEnv(environment);
    setOpen(open === c.id ? null : c.id);
  };

  const connect = async (c: Carrier) => {
    const missing: FieldErrors = {};
    for (const f of c.capabilities.credentialField ?? []) if (!(values[f.key] ?? '').trim()) missing[f.key] = `اكتب ${f.label}.`;
    setErrors(missing);
    if (Object.keys(missing).length) return;
    setBusy(true);
    setErrors({});
    try {
      await api('POST', `/admin/carriers/${c.id}/connect`, { environment: env, credentials: values });
      notify.success(`تم ربط ${c.name}`, { description: 'نجح اختبار الاتصال بحسابك لدى الشركة.' });
      setValues({});
      setOpen(null);
      await reload();
    } catch (e) {
      setErrors(e instanceof ApiError ? e.fields : {});
      notify.error(`تعذّر ربط ${c.name}`, { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card icon={Truck} title="شركات الشحن المربوطة بحسابك" description="اربط حسابك لدى شركة الشحن، فتُنشأ الشحنات وتُطبع البوالص وتتحدث الحالات تلقائيًا.">
      <div className="space-y-2">
        {list.map((c) => {
          const conn = c.connections.find((x) => x.environment === 'prod') ?? c.connections[0];
          return (
            <div key={c.id} className="rounded-container border border-[var(--c-line)] p-3 space-y-3">
              <div className="flex items-center gap-3">
                <span className="flex-1 text-sm text-[var(--c-text)]">{c.name}</span>
                <StatusPill ok={conn?.status === 'ok'} okText={conn?.environment === 'test' ? 'مربوط (تجربة)' : 'مربوط'} badText={conn ? 'يحتاج إعادة الربط' : 'غير مربوط'} />
                {conn && (
                  <button
                    type="button"
                    onClick={() => setStatementFor({ id: c.id, name: c.name, open: true })}
                    className="motion-micro inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control text-xs bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] cursor-pointer"
                    title="كشف الشركة كما هو: Excel أو CSV أو رابط Google Sheets"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    استيراد كشف التحصيل
                  </button>
                )}
                {conn?.status === 'reconnect_required' && (
                  <button
                    type="button"
                    onClick={() => openForm(c, conn.environment)}
                    className="motion-micro inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control text-xs bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    إعادة الربط
                  </button>
                )}
                {conn?.environment === 'test' && (
                  <button
                    type="button"
                    onClick={() => openForm(c, 'prod')}
                    className="motion-micro inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control text-xs bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    ربط حساب التشغيل
                  </button>
                )}
                {conn ? (
                  <button
                    type="button"
                    onClick={() => setRemoving({ id: c.id, name: c.name, environment: conn.environment })}
                    className="motion-micro inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control text-xs bg-[var(--c-surface)] border border-rose-300 text-rose-700 cursor-pointer"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    إلغاء الربط
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openForm(c, 'prod')}
                    className="motion-micro inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control text-xs bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    ربط الحساب
                  </button>
                )}
              </div>
              {!c.capabilities.cancel && c.capabilities.cancelNote && <p className="text-[11px] text-[var(--c-muted)]">إلغاء الشحنة: {c.capabilities.cancelNote}</p>}
              {open === c.id && (
                <div className="motion-enter space-y-3">
                  {c.testEnv && <Chips label="الحساب" options={ENVS} value={env} onChange={(v) => (setValues({}), setErrors({}), setEnv(v as 'prod' | 'test'))} />}
                  {c.testEnv && env === 'test' && <p className="text-xs text-[var(--c-muted)]">حساب التجربة لفحص الربط فقط، ولا تُنشأ منه شحنات للطلبات.</p>}
                  {(c.capabilities.credentialField ?? []).map((f) => (
                    <Field key={f.key} label={f.label} hint={f.help} error={errors[f.key]} className="max-w-md">
                      <input
                        type={f.secret ? 'password' : 'text'}
                        dir="ltr"
                        autoComplete="off"
                        value={values[f.key] ?? ''}
                        onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                        className={inputCls}
                      />
                    </Field>
                  ))}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void connect(c)}
                    className="motion-micro motion-press inline-flex items-center gap-1.5 h-10 px-4 rounded-control text-xs bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] disabled:opacity-60 cursor-pointer"
                  >
                    {busy ? <DotsSpinner /> : 'اختبار الاتصال والربط'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <ConfirmDialog
        open={removing !== null}
        destructive
        title={`إلغاء ربط ${removing?.name ?? ''}`}
        description="تُحذف بيانات الربط من CoCo Orders، ولا تُنشأ شحنات جديدة عند الشركة حتى تربط الحساب من جديد. الشحنات الحالية تبقى."
        confirmLabel="إلغاء الربط"
        doneMessage={false}
        onConfirm={() => {
          const r = removing;
          setRemoving(null);
          // Success is said only after the server answers (it used to show before, even on failure).
          if (r)
            void api('DELETE', `/admin/carriers/${r.id}/connect?environment=${r.environment}`).then(
              () => (notify.success('تم إلغاء الربط'), reload()),
              (e) => notify.error('تعذّر إلغاء الربط', { description: errorMessage(e) }),
            );
        }}
        onCancel={() => setRemoving(null)}
      />
      {statementFor && (
        <ImportDialog spec={statementImportSpec(statementFor.id, statementFor.name)} open={statementFor.open} onClose={() => setStatementFor({ ...statementFor, open: false })} />
      )}
    </Card>
  );
}
