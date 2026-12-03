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
        <div className="rounded-container border border-[#DEE0ED] bg-[#FFFFFF] p-3 text-center">
          <span className="block text-xl font-bold text-[#252943]">
            {connected.length} / {PLATFORMS.length}
          </span>
          <span className="text-xs text-[#252943]">منصات مربوطة</span>
        </div>
        <div className="rounded-container border border-[#DEE0ED] bg-[#FFFFFF] p-3 text-center">
          <span className="block text-xl font-bold text-[#252943]">{STORE_EVENTS.length}</span>
          <span className="text-xs text-[#252943]">أحداث جاهزة للمتجر</span>
        </div>
        <div className="rounded-container border border-[#DEE0ED] bg-[#FFFFFF] p-3 text-center">
          <span className="block text-xl font-bold text-[#252943]">{t.serverSide ? 'مفعّل' : 'متوقف'}</span>
          <span className="text-xs text-[#252943]">الإرسال من المنصة</span>
        </div>
      </div>

      <div className="rounded-container border border-[#DEE0ED] bg-white p-3 space-y-2">
        <div className="flex items-center gap-2 text-sm font-bold text-[#252943]">
          <Workflow className="w-4 h-4 text-[#252943]" />
          الأحداث التي سيُرسلها المتجر
        </div>
        <div className="flex flex-wrap gap-1.5" dir="ltr">
          {STORE_EVENTS.map((event) => (
            <span key={event} className="rounded-badge bg-[#F1F2F8] px-2 py-1 text-xs font-mono font-bold text-[#252943]">
              {event}
            </span>
          ))}
        </div>
        <p className="text-xs text-[#252943]">كل حدث سيحصل على رقم مميز واحد، حتى لا يُحسب مرتين عند إرساله من المتصفح ومن المنصة.</p>
      </div>

      <div
        className={`flex items-start gap-2 rounded-container border p-3 text-xs ${ready ? 'border-[#DEE0ED] bg-[#F1F2F8] text-[#252943]' : 'border-[#3A4EFB] bg-[#F1F2F8] text-[#252943]'}`}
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
