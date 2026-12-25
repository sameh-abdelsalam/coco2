import { useState } from 'react';
import { CheckCircle2, Circle, ListChecks, PlugZap, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/data-table';
import { installCocoPay, uninstallCocoPay } from '@/lib/api/integrations-api';
import { reportFailure } from '@/lib/api/records';
import { usePayGateway } from '@/lib/api/pay-gateway-api';
import { startSteps } from '@/lib/coco-pay';
import type { Integration } from '@/lib/integrations-store';
import { notify } from '@/lib/notify';

/** Installs CoCo Pay: its settings open at once, and customers see nothing until it is turned on. */
export function InstallCocoPayButton() {
  const [busy, setBusy] = useState(false);
  const install = () => {
    setBusy(true);
    void installCocoPay().then((error) => {
      setBusy(false);
      if (error) return reportFailure(error);
      notify.success('تم تركيب CoCo Pay', { description: 'أكمل خطوات التشغيل من الإعدادات. لا تظهر الطريقة للعملاء قبل تفعيلها.' });
    });
  };
  return (
    <button
      type="button"
      onClick={install}
      disabled={busy}
      className="motion-micro motion-press inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] text-xs font-bold hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <PlugZap className="w-4 h-4" />
      تركيب
    </button>
  );
}

/** CoCo Pay's page before it is installed: what it does and what it needs. */
export const CocoPayIntro = () => (
  <Card icon={PlugZap} title="تركيب CoCo Pay" description="يؤكد التحويلات على فودافون كاش وانستا باي تلقائيًا من رسائل هاتفك.">
    <div className="space-y-3 text-xs text-[var(--c-text-2)] leading-relaxed">
      <p>يحوّل العميل المبلغ إلى رقمك مباشرة، ويقرأ التطبيق رسالة التحويل على هاتفك، فيتأكد الطلب المطابق لها تلقائيًا. لا يمر المبلغ على المنصة.</p>
      <p>المطلوب: هاتف أندرويد عليه شريحة المحفظة أو تطبيق انستا باي، ويبقى متصلًا بالإنترنت.</p>
      <InstallCocoPayButton />
    </div>
  </Card>
);

/** The steps from installing to the first confirmed transfer, each marked from the store's own state; gone once all are done. */
export function CocoPayStartCard({ channels }: { channels: Integration[] }) {
  const { loaded, devices } = usePayGateway();
  if (!loaded) return null;
  const steps = startSteps(channels, devices);
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done);
  return (
    <Card
      icon={ListChecks}
      title="خطوات تشغيل CoCo Pay"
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
export function UninstallCocoPay() {
  const [asking, setAsking] = useState(false);
  return (
    <Card icon={Trash2} title="إزالة CoCo Pay" description="تختفي فودافون كاش وانستا باي من المتجر، وتبقى التحويلات والطلبات المدفوعة بها كما هي.">
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="motion-micro h-9 px-4 rounded-control border border-rose-300 bg-[var(--c-surface)] text-rose-700 text-xs font-bold hover:bg-rose-50 cursor-pointer"
      >
        إزالة CoCo Pay
      </button>
      <ConfirmDialog
        open={asking}
        destructive
        title="إزالة CoCo Pay"
        description="تُحذف أرقام الاستلام وإعدادات الطريقتين، وتُكتب من جديد عند التركيب مرة أخرى. تبقى التحويلات والطلبات السابقة كما هي. لا يمكن الإزالة وهناك طلب ينتظر تحويلًا أو تأخر تحويله."
        confirmLabel="إزالة"
        doneMessage={false}
        onConfirm={() => {
          setAsking(false);
          void uninstallCocoPay().then((error) => (error ? reportFailure(error) : notify.success('تمت إزالة CoCo Pay')));
        }}
        onCancel={() => setAsking(false)}
      />
    </Card>
  );
}
