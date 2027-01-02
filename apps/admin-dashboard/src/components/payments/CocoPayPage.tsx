import { useState } from 'react';
import { CheckCircle2, Circle, Download, ListChecks, PlugZap, Trash2, TriangleAlert } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ConfirmDialog } from '@/components/data-table';
import { CocoPayDevicesCard } from '@/components/payments/CocoPayDevicesCard';
import { installCocoPay, uninstallCocoPay } from '@/lib/api/integrations-api';
import { usePayGateway } from '@/lib/api/pay-gateway-api';
import { reportFailure } from '@/lib/api/records';
import { COCO_PAY_ID, phoneBlock, startSteps } from '@/lib/coco-pay';
import { useCollection } from '@/lib/collection';
import { integrationsStore, type Integration } from '@/lib/integrations-store';
import { notify } from '@/lib/notify';

/** Settings > CoCo Pay and its phones: install it, link a phone, what is left to run it, and its phones. */
export function CocoPayPage() {
  const [apps] = useCollection(integrationsStore);
  const { loaded, failed, devices } = usePayGateway();
  const app = apps.find((a) => a.id === COCO_PAY_ID)!;
  if (!app.installed) return <Intro />;
  // Until the phones are read nothing is guessed about whether one is linked.
  if (!loaded)
    return (
      <div className="flex justify-center py-6">
        {failed ? <p className="text-xs text-rose-700">تعذّرت قراءة الهواتف المربوطة. أعد فتح الصفحة للمحاولة مرة أخرى.</p> : <DotsSpinner />}
      </div>
    );
  const warning = app.enabled ? phoneBlock(devices) : undefined;
  return (
    <div className="space-y-3">
      {warning && (
        <div role="alert" className="motion-enter rounded-surface border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="flex items-start gap-1.5">
            <TriangleAlert className="w-4 h-4 shrink-0 text-amber-600" />
            {warning}
          </p>
        </div>
      )}
      <StartCard app={app} />
      <CocoPayDevicesCard />
      <Uninstall />
    </div>
  );
}

/** Before it is installed: what it does and what it needs. */
function Intro() {
  const [busy, setBusy] = useState(false);
  const install = () => {
    setBusy(true);
    void installCocoPay().then((error) => {
      setBusy(false);
      if (error) return reportFailure(error);
      notify.success('تم تركيب كوكو باي', { description: 'اربط هاتفك لتتأكد التحويلات تلقائيًا.' });
    });
  };
  return (
    <Card icon={Download} title="تركيب كوكو باي" description="يؤكد تحويلات العملاء تلقائيًا من رسائل هاتفك.">
      <div className="space-y-3 text-xs leading-relaxed text-[var(--c-text-2)]">
        <p>
          يحوّل العميل المبلغ إلى المتجر مباشرة ويكتب آخر 4 أرقام من رقم موبايله أو من رقم العملية، ويقرأ التطبيق رسالة التحويل على هاتفك، فيتأكد الطلب تلقائيًا. لا يمر المبلغ على
          المنصة.
        </p>
        <p>المطلوب: هاتف أندرويد تصله رسائل SMS من المحفظة أو البنك، ويبقى متصلًا بالإنترنت.</p>
        <button
          type="button"
          onClick={install}
          disabled={busy}
          className="motion-micro motion-press inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] font-bold hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {busy ? <DotsSpinner /> : <PlugZap className="w-4 h-4" />}
          تركيب
        </button>
      </div>
    </Card>
  );
}

/** The steps to the first confirmed transfer, each marked from the store's own state; gone once all are done. */
function StartCard({ app }: { app: Integration }) {
  const { devices, confirmed } = usePayGateway();
  const steps = startSteps(app, devices, confirmed);
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done);
  return (
    <Card
      icon={ListChecks}
      title="خطوات تشغيل كوكو باي"
      description="من التركيب إلى أول تحويل يتأكد تلقائيًا."
      aside={
        <span className="text-xs font-medium text-[var(--c-brand)]">
          اكتملت {done} من {steps.length} خطوات
        </span>
      }
    >
      <ul className="space-y-3">
        {steps.map((s) => (
          <li key={s.id} className="flex items-start gap-2 text-xs">
            {s.done ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--c-brand)]" role="img" aria-label="مكتملة" />
            ) : (
              <Circle className="w-4 h-4 shrink-0 text-[var(--c-muted)]" role="img" aria-label="لم تكتمل" />
            )}
            <div>
              <p className={s === next ? 'font-bold text-[var(--c-text)]' : 'text-[var(--c-text)]'}>{s.title}</p>
              {!s.done && <p className="mt-0.5 leading-relaxed text-[var(--c-text-2)]">{s.how}</p>}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Removes CoCo Pay from the store; the server refuses while an order waits for a transfer. */
function Uninstall() {
  const [asking, setAsking] = useState(false);
  return (
    <Card icon={Trash2} title="إزالة كوكو باي" description="تختفي طرق التحويل من المتجر، وتبقى التحويلات والطلبات المدفوعة بها كما هي.">
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="motion-micro h-9 px-4 rounded-control border border-rose-300 bg-[var(--c-surface)] text-rose-700 text-xs font-bold hover:bg-rose-50 cursor-pointer"
      >
        إزالة كوكو باي
      </button>
      <ConfirmDialog
        open={asking}
        destructive
        title="إزالة كوكو باي"
        description="تُحذف طرق التحويل وإعداداتها، وتُكتب من جديد عند التركيب مرة أخرى. لا يمكن الإزالة وهناك طلب ينتظر تحويلًا أو تأخر تحويله."
        confirmLabel="إزالة"
        doneMessage={false}
        onConfirm={() => {
          setAsking(false);
          void uninstallCocoPay().then((error) => (error ? reportFailure(error) : notify.success('تمت إزالة كوكو باي')));
        }}
        onCancel={() => setAsking(false)}
      />
    </Card>
  );
}
