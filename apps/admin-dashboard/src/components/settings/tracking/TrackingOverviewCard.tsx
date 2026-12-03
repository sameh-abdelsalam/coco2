import { CheckCircle2, CircleAlert, Server, Workflow } from 'lucide-react';
import { SettingsCard } from '../SettingsCard';
import { PLATFORMS, isConnected, type TrackingCardProps } from './tracking-config';

const STORE_EVENTS = ['PageView', 'ViewContent', 'AddToCart', 'InitiateCheckout', 'Purchase'];

/** First card in the ads center: connection health and the standard storefront event coverage. */
export function TrackingOverviewCard({ t }: TrackingCardProps) {
  const connected = PLATFORMS.filter((platform) => isConnected(t[platform.key]));
  const ready = connected.length > 0 && t.serverSide;

  return (
    <SettingsCard title="مركز الإعلانات" hint="كل ما تحتاجه لربط إعلاناتك وقياس جودة الطلبات من مكان واحد.">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="rounded-container border border-[#D4D4D4] bg-[#FFFFFF] p-3 text-center">
          <span className="block text-xl font-bold text-[#000000]">
            {connected.length} / {PLATFORMS.length}
          </span>
          <span className="text-xs text-[#000000]">منصات مربوطة</span>
        </div>
        <div className="rounded-container border border-[#D4D4D4] bg-[#FFFFFF] p-3 text-center">
          <span className="block text-xl font-bold text-[#000000]">{STORE_EVENTS.length}</span>
          <span className="text-xs text-[#000000]">أحداث جاهزة للمتجر</span>
        </div>
        <div className="rounded-container border border-[#D4D4D4] bg-[#FFFFFF] p-3 text-center">
          <span className="block text-xl font-bold text-[#000000]">{t.serverSide ? 'مفعّل' : 'متوقف'}</span>
          <span className="text-xs text-[#000000]">الإرسال من المنصة</span>
        </div>
      </div>

      <div className="rounded-container border border-[#D4D4D4] bg-white p-3 space-y-2">
        <div className="flex items-center gap-2 text-sm font-bold text-[#000000]">
          <Workflow className="w-4 h-4 text-[#000000]" />
          الأحداث التي سيُرسلها المتجر
        </div>
        <div className="flex flex-wrap gap-1.5" dir="ltr">
          {STORE_EVENTS.map((event) => (
            <span key={event} className="rounded-badge bg-[#F2F2F2] px-2 py-1 text-xs font-mono font-bold text-[#000000]">
              {event}
            </span>
          ))}
        </div>
        <p className="text-xs text-[#000000]">كل حدث سيحصل على رقم مميز واحد، حتى لا يُحسب مرتين عند إرساله من المتصفح ومن المنصة.</p>
      </div>

      <div
        className={`flex items-start gap-2 rounded-container border p-3 text-xs ${ready ? 'border-[#D4D4D4] bg-[#F2F2F2] text-[#000000]' : 'border-[#1DB954] bg-[#F2F2F2] text-[#000000]'}`}
      >
        {ready ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <CircleAlert className="w-4 h-4 shrink-0" />}
        <span>
          {ready ? 'إعدادات الواجهة مكتملة. سيبدأ الإرسال الحقيقي عند تشغيل المتجر والخلفية.' : 'اربط منصة واحدة على الأقل وفعّل الإرسال من المنصة لتكون جاهزًا عند تشغيل المتجر.'}
        </span>
        <Server className="w-4 h-4 shrink-0 ms-auto" />
      </div>
    </SettingsCard>
  );
}
