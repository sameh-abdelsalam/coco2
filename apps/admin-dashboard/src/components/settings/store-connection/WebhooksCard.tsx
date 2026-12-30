import { useEffect, useState } from 'react';
import { Plus, Send, Trash2, Webhook } from 'lucide-react';
import { cn } from 'cn';
import { Card } from '@/components/ui/card';
import { Field, FieldError, chipCls, inputCls } from '@/components/common/form';
import { ConfirmDialog, DetailsTable } from '@/components/data-table';
import { CopyField } from '@/components/common/CopyField';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';
import { useRead } from '@/lib/last-seen';
import { cairoFormat } from '@/lib/order-dates';
import { DateLines } from '@/components/common/DateLines';

interface Endpoint {
  id: string;
  url: string;
  events: string[];
  active: boolean;
  secret?: string;
  secretEnd: string;
}

interface Delivery {
  id: string;
  endpointId: string;
  event: string;
  status: 'pending' | 'sent' | 'failed';
  attempts: number;
  responseCode: number;
  error?: string;
  createdAt: string;
  nextAt: string;
}

/** The events a store can receive, in the merchant's words. */
const EVENTS: { id: string; label: string }[] = [
  { id: 'order.created', label: 'طلب جديد' },
  { id: 'order.status_changed', label: 'تغيّر حالة الطلب' },
  { id: 'payment.confirmed', label: 'اكتمال الدفع' },
  { id: 'stock.changed', label: 'تغيّر المخزون' },
];
const eventLabel = (id: string) => EVENTS.find((e) => e.id === id)?.label ?? (id === 'ping' ? 'تجربة' : id);
const STATUS: Record<Delivery['status'], { label: string; tone: string }> = {
  sent: { label: 'وصل', tone: 'text-[var(--c-brand)]' },
  pending: { label: 'إعادة المحاولة لاحقًا', tone: 'text-amber-700' },
  failed: { label: 'فشل', tone: 'text-rose-700' },
};
const timeFmt = cairoFormat({ timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: 'numeric', minute: '2-digit' });

/**
 * Webhooks out (storefront plan S6, owner 2026-11-29): addresses on the store's own systems that
 * CoCo Orders calls when an order is created, changes status, is fully paid, or when stock changes.
 * Each call is signed with the address's secret (shown once) and retried; the log shows each one.
 */
export function WebhooksCard() {
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<Endpoint | null>(null);
  const [testing, setTesting] = useState('');
  const [deleting, setDeleting] = useState<Endpoint | null>(null);

  const seen = useRead(
    'webhooks',
    () =>
      Promise.all([api<{ data: Endpoint[] }>('GET', '/admin/webhooks'), api<{ data: Delivery[] }>('GET', '/admin/webhooks/deliveries')]).then(([a, b]) => ({
        list: a.data,
        log: b.data,
      })),
    { areas: ['webhooks'], maxAge: 60_000 },
  );
  const list = seen.data?.list ?? null;
  const log = seen.data?.log ?? [];
  const reload = seen.reload;
  useEffect(() => {
    if (seen.error) notify.error('تعذّر تحميل عناوين الإشعارات', { description: seen.error });
  }, [seen.error]);

  const add = async () => {
    setError('');
    setSaving(true);
    try {
      const res = await api<{ data: Endpoint }>('POST', '/admin/webhooks', { url: url.trim(), events });
      setCreated(res.data);
      setUrl('');
      setEvents([]);
      notify.success('تمت إضافة العنوان', { description: 'انسخ المفتاح السري الآن، فلن يظهر مرة أخرى.' });
      await reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.fields.url || e.fields.events || e.message : errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const test = async (ep: Endpoint) => {
    setTesting(ep.id);
    try {
      const res = await api<{ message: string }>('POST', `/admin/webhooks/${ep.id}/test`);
      notify.success('أُرسلت التجربة', { description: res.message });
      window.setTimeout(() => void reload(), 6000);
    } catch (e) {
      notify.error('تعذّر إرسال التجربة', { description: errorMessage(e) });
    } finally {
      setTesting('');
    }
  };

  const toggle = (id: string) => setEvents((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <Card
      icon={Webhook}
      title="إشعارات لأنظمتك (Webhooks)"
      description="يرسل CoCo Orders طلب POST موقّعًا إلى عنوانك عند كل حدث تختاره، فيعرف متجرك أو نظامك بالطلبات والمخزون فورًا. يُعاد الإرسال تلقائيًا إذا لم يرد خادمك."
    >
      {list === null && seen.error ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-rose-700">تعذّر تحميل عناوين الإشعارات.</p>
          <button type="button" onClick={() => void reload()} className="motion-micro text-xs font-bold text-[var(--c-brand)] cursor-pointer">
            حاول مرة أخرى
          </button>
        </div>
      ) : list === null ? (
        <div className="flex justify-center py-4">
          <DotsSpinner />
        </div>
      ) : (
        <>
          {created?.secret && (
            <div className="rounded-container border border-amber-300 bg-amber-50 p-3 space-y-2 text-xs text-amber-900">
              <p>المفتاح السري لهذا العنوان. انسخه الآن واحفظه في خادمك، فلن يظهر مرة أخرى. يتحقق به خادمك من توقيع كل طلب (X-Coco-Signature).</p>
              <CopyField value={created.secret} label="المفتاح السري" />
            </div>
          )}
          {list.length > 0 && (
            <DetailsTable
              headers={['العنوان', 'الأحداث', 'المفتاح', 'إجراءات']}
              rows={list.map((ep) => [
                <span dir="ltr" className="break-all">
                  {ep.url}
                </span>,
                ep.events.length ? ep.events.map(eventLabel).join('، ') : 'كل الأحداث',
                <span dir="ltr" className="font-mono">
                  ...{ep.secretEnd}
                </span>,
                <span className="inline-flex gap-1">
                  <button
                    type="button"
                    onClick={() => void test(ep)}
                    disabled={!!testing}
                    title="إرسال تجربة"
                    aria-label={`إرسال تجربة إلى ${ep.url}`}
                    className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] cursor-pointer"
                  >
                    {testing === ep.id ? <DotsSpinner /> : <Send className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(ep)}
                    title="حذف العنوان"
                    aria-label={`حذف ${ep.url}`}
                    className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-rose-700 border border-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </span>,
              ])}
            />
          )}
          <div className="space-y-2 rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3">
            <Field label="عنوان جديد" hint="عنوان https على خادمك أو خدمتك (لا يُقبل عنوان محلي).">
              <input
                value={url}
                onChange={(e) => (setUrl(e.target.value), setError(''))}
                dir="ltr"
                placeholder="https://example.com/coco/webhook"
                className={cn(inputCls, 'text-left')}
              />
            </Field>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-[var(--c-text-2)]">الأحداث:</span>
              {EVENTS.map((e) => (
                <button key={e.id} type="button" onClick={() => toggle(e.id)} className={chipCls(events.includes(e.id))}>
                  {e.label}
                </button>
              ))}
              <span className="text-[11px] text-[var(--c-muted)]">{events.length ? '' : 'بدون اختيار: كل الأحداث'}</span>
            </div>
            <FieldError message={error} />
            <button
              type="button"
              onClick={() => void add()}
              disabled={saving || !url.trim()}
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-50"
            >
              {saving ? <DotsSpinner /> : <Plus className="w-3.5 h-3.5" />}
              إضافة العنوان
            </button>
          </div>
          <div className="space-y-1.5">
            <span className="block text-xs text-[var(--c-text-2)]">سجل الإرسال (آخر 30)</span>
            {log.length === 0 ? (
              <p className="text-xs text-[var(--c-muted)] text-center py-3">لم يُرسل شيء بعد.</p>
            ) : (
              <DetailsTable
                headers={['الوقت', 'الحدث', 'النتيجة', 'المحاولات', 'رد الخادم']}
                rows={log.slice(0, 30).map((d) => [
                  <span className="text-[var(--c-text-2)]">
                    <DateLines text={timeFmt.format(new Date(d.createdAt))} />
                  </span>,
                  eventLabel(d.event),
                  <span className={(STATUS[d.status] ?? STATUS.pending).tone} title={d.error}>
                    {(STATUS[d.status] ?? STATUS.pending).label}
                  </span>,
                  d.attempts,
                  d.responseCode ? <span dir="ltr">{d.responseCode}</span> : d.error ? <span className="text-[11px] text-[var(--c-text-2)]">{d.error}</span> : '-',
                ])}
              />
            )}
          </div>
        </>
      )}
      <ConfirmDialog
        open={deleting !== null}
        destructive
        title="حذف العنوان"
        description={`لن يُرسل CoCo Orders أي إشعار بعد الآن إلى ${deleting?.url ?? ''}.`}
        confirmLabel="حذف"
        doneMessage={false}
        onConfirm={() => {
          const ep = deleting;
          setDeleting(null);
          if (ep)
            void api('DELETE', `/admin/webhooks/${ep.id}`).then(
              () => {
                notify.success('تم حذف العنوان');
                setCreated((c) => (c?.id === ep.id ? null : c));
                return reload();
              },
              (e) => notify.error('تعذّر الحذف', { description: errorMessage(e) }),
            );
        }}
        onCancel={() => setDeleting(null)}
      />
    </Card>
  );
}
