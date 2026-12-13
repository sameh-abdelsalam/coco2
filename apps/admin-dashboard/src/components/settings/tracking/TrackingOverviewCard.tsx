import { CheckCircle2, CircleAlert, LayoutDashboard, Server, Workflow } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { PLATFORMS, isConnected, type TrackingCardProps } from './tracking-config';

const STORE_EVENTS = ['PageView', 'ViewContent', 'AddToCart', 'InitiateCheckout', 'Purchase'];

/** First card in the ads center: connection health and the standard storefront event coverage. */
export function TrackingOverviewCard({ t }: TrackingCardProps) {
  const connected = PLATFORMS.filter((platform) => isConnected(t[platform.key]));
  const ready = connected.length > 0 && t.serverSide;

  return (
    <Card icon={LayoutDashboard} title="مركز الإعلانات" description="كل ما تحتاجه لربط إعلاناتك وقياس جودة الطلبات من مكان واحد.">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3 text-center">
          <span className="block text-xl font-bold text-[var(--c-text)]">
            {connected.length} / {PLATFORMS.length}
          </span>
          <span className="text-xs text-[var(--c-text-2)]">منصات مربوطة</span>
        </div>
        <div className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3 text-center">
          <span className="block text-xl font-bold text-[var(--c-text)]">{STORE_EVENTS.length}</span>
          <span className="text-xs text-[var(--c-text-2)]">أحداث جاهزة للمتجر</span>
        </div>
        <div className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3 text-center">
          <span className="block text-xl font-bold text-[var(--c-text)]">{t.serverSide ? 'مفعّل' : 'متوقف'}</span>
          <span className="text-xs text-[var(--c-text-2)]">الإرسال من المنصة</span>
        </div>
      </div>

      <div className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface)] p-3 space-y-2">
        <div className="flex items-center gap-2 text-sm font-bold text-[var(--c-text)]">
          <Workflow className="w-4 h-4 text-[var(--c-brand)]" />
          الأحداث التي سيُرسلها المتجر
        </div>
        <div className="flex flex-wrap gap-1.5" dir="ltr">
          {STORE_EVENTS.map((event) => (
            <span key={event} className="rounded-badge bg-[var(--c-brand-soft)] px-2 py-1 text-xs font-mono font-bold text-[var(--c-brand)]">
              {event}
            </span>
          ))}
        </div>
        <p className="text-xs text-[var(--c-text-2)]">كل حدث سيحصل على رقم مميز واحد، حتى لا يُحسب مرتين عند إرساله من المتصفح ومن المنصة.</p>
      </div>

      <div
        className={`flex items-start gap-2 rounded-container border p-3 text-xs ${ready ? 'border-[var(--c-brand)]/30 bg-[var(--c-brand-soft)] text-[var(--c-brand)]' : 'border-amber-200 bg-amber-50 text-amber-800'}`}
      >
        {ready ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <CircleAlert className="w-4 h-4 shrink-0" />}
        <span>
          {ready
            ? 'التتبع جاهز: تُرسل أحداث المتجر إلى المنصات المربوطة من متصفح العميل ومن المنصة.'
            : 'اربط منصة واحدة على الأقل وفعّل الإرسال من المنصة، حتى لا تضيع الأحداث مع مانعات الإعلانات.'}
        </span>
        <Server className="w-4 h-4 shrink-0 ms-auto" />
      </div>
    </Card>
  );
}
