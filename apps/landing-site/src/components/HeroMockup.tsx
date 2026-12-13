// Illustration beside the hero, on computers only (phones and tablets go straight to the calculator; owner, 2026-12-13): the customer's iPhone open on the store's WhatsApp chat,
// one order from confirmation to shipping (the wording follows metachannels/templates.go), and around it
// what the merchant sees at the same time. The phone's frame is Devices.css's iPhone 14 Pro (iphone-frame.css). Example names and amounts.
import type { ReactNode } from 'react';
import * as m from 'motion/react-m';
import { BatteryFull, CheckCheck, ChevronRight, Mic, Phone, Plus, Signal, Store, TrendingUp, Video, Wallet, Wifi, type LucideIcon } from 'lucide-react';
import '../iphone-frame.css';
import { useLang, type T } from '../i18n';

// One chat bubble; they arrive one after another like a live chat.
function Bubble({ order, time, mine, buttons, children }: { order: number; time: string; mine?: boolean; buttons?: string[]; children: ReactNode }) {
  return (
    <m.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: 0.5 + order * 0.8 }}
      className={mine ? 'self-end max-w-[70%]' : 'self-start w-[88%]'}
    >
      {/* The buttons sit inside the message, under a thin line, as WhatsApp shows them. */}
      <div className={`chat-bubble overflow-hidden ${mine ? 'bg-[#005C4B]' : 'bg-[#202C33]'}`}>
        <div className="px-3 py-2">
          {children}
          <span className="mt-1 flex items-center justify-end gap-1 text-[8px] leading-none text-white/55">
            {time} {mine && <CheckCheck size={11} className="text-[#53BDEB]" />}
          </span>
        </div>
        {buttons?.map((b) => (
          <div key={b} className="py-1.5 text-center text-[#53BDEB] border-t border-white/10">
            {b}
          </div>
        ))}
      </div>
    </m.div>
  );
}

// What the merchant gets, floating beside the phone. `place` sets the corner.
function SideCard({ icon: Icon, title, value, note, place, order }: { icon: LucideIcon; title: T; value: T; note: T; place: string; order: number }) {
  const { t } = useLang();
  return (
    <m.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.4 + order * 0.25 }}
      className={`absolute z-10 w-[9.25rem] xl:w-44 ${place}`}
    >
      <div
        className="hero-float text-center p-3.5 xl:p-4 bg-[#0E2018]/95 border border-brand/40 shadow-[0_18px_40px_-14px_rgb(0_0_0/0.8)]"
        style={{ animationDelay: `${order * -1.3}s` }}
      >
        <span className="w-9 h-9 mx-auto mb-2.5 flex items-center justify-center bg-brand/20 border border-brand/40 text-[#4ADE80]">
          <Icon size={18} />
        </span>
        <div className="text-xs text-white/65">{t(title)}</div>
        <div className="my-0.5 text-base xl:text-lg font-medium text-white">{t(value)}</div>
        <div className="text-[11px] leading-snug text-balance text-[#4ADE80]">{t(note)}</div>
      </div>
    </m.div>
  );
}

export function HeroMockup() {
  const { t } = useLang();
  return (
    <div className="hero-phone-area hidden lg:block relative w-full max-w-[560px] mx-auto text-start">
      {/* Soft green light behind the phone. */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(closest-side,rgb(198_244_50/0.45),transparent)]" aria-hidden />

      <m.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8 }}
        role="img"
        aria-label={t({
          ar: 'محادثة واتساب على موبايل العميل: متجر نور يطلب تأكيد الطلب، والعميل يؤكده، ثم يصله خبر الشحن',
          en: 'A WhatsApp chat on the customer phone: the store asks to confirm the order, the customer confirms, then hears it has shipped',
        })}
        className="relative mx-auto w-fit shadow-[0_40px_80px_-24px_rgb(0_0_0/0.9)]"
      >
        <div className="device-iphone-14-pro device-black">
          <div className="device-frame">
            <div className="device-screen overflow-hidden">
              <div className="phone-screen relative flex flex-col bg-[#0B141A] text-[10.5px] leading-[1.7] text-white">
                {/* Status bar; the Dynamic Island comes from the frame. */}
                <div dir="ltr" className="shrink-0 h-9 px-5 pb-0.5 flex items-center justify-between bg-[#1F2C34] text-xs">
                  <span>9:41</span>
                  <span className="flex items-center gap-1">
                    <Signal size={12} /> <Wifi size={12} /> <BatteryFull size={16} />
                  </span>
                </div>
                {/* The chat's header. */}
                <div className="shrink-0 px-2.5 pb-2 flex items-center gap-2 bg-[#1F2C34]">
                  <ChevronRight size={18} className="text-[#53BDEB] ltr:rotate-180" />
                  <span className="w-8 h-8 shrink-0 flex items-center justify-center bg-brand phone-pill">
                    <Store size={16} />
                  </span>
                  <span className="flex-1 leading-tight">
                    <span className="block text-[13px] font-medium">{t({ ar: 'متجر نور', en: 'Noor Store' })}</span>
                    <span className="text-[10px] text-white/55">{t({ ar: 'حساب أعمال', en: 'Business account' })}</span>
                  </span>
                  <Video size={17} className="text-[#53BDEB]" />
                  <Phone size={15} className="text-[#53BDEB] mx-1" />
                </div>

                <div className="flex-1 min-h-0 overflow-hidden px-3 py-4 flex flex-col gap-3.5">
                  <Bubble order={0} time="9:38" buttons={[t({ ar: 'تأكيد الطلب', en: 'Confirm order' }), t({ ar: 'إلغاء الطلب', en: 'Cancel order' })]}>
                    {t({ ar: 'أهلًا يا أحمد', en: 'Hello Ahmed' })}
                    <br />
                    {t({ ar: 'رقم الطلب:', en: 'Order number:' })} <b>OR-10401</b>
                    <br />
                    {t({ ar: 'الإجمالي:', en: 'Total:' })} <b>{t({ ar: '850 ج.م', en: '850 EGP' })}</b>
                  </Bubble>
                  <Bubble order={1} time="9:39" mine>
                    {t({ ar: 'تأكيد الطلب', en: 'Confirm order' })}
                  </Bubble>
                  <Bubble order={2} time="9:39">
                    {t({ ar: 'تمام، طلبك رقم', en: 'Order' })} <b>OR-10401</b> {t({ ar: 'اتأكد', en: 'is confirmed' })}
                  </Bubble>
                  <Bubble order={3} time="9:41">
                    {t({ ar: 'طلبك اتشحن، والمندوب هيكلمك', en: 'Your order is on its way' })}
                  </Bubble>
                </div>

                {/* The typing bar and the home line. */}
                <div className="shrink-0 px-2.5 pt-1.5 pb-4 flex items-center gap-2 bg-[#1F2C34] text-white/45">
                  <Plus size={18} className="text-[#53BDEB]" />
                  <span className="flex-1 px-3 py-1 bg-[#2A3942] phone-pill">{t({ ar: 'اكتب رسالة', en: 'Message' })}</span>
                  <Mic size={17} className="text-[#53BDEB]" />
                </div>
                <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-24 h-1 bg-white/70 phone-pill" />
              </div>
            </div>
          </div>
          <div className="device-stripe" />
          <div className="device-header" />
          <div className="device-sensors" />
          <div className="device-btns" />
          <div className="device-power" />
          <div className="device-home" />
        </div>
      </m.div>

      <SideCard
        order={0}
        place="top-16 start-0"
        icon={Wallet}
        title={{ ar: 'تحويل وصل', en: 'Transfer received' }}
        value={{ ar: '300 ج.م', en: '300 EGP' }}
        note={{ ar: 'اتطابق مع الطلب تلقائيًا', en: 'Matched to its order automatically' }}
      />
      <SideCard
        order={1}
        place="bottom-20 end-0"
        icon={TrendingUp}
        title={{ ar: 'صافي ربح اليوم', en: 'Net profit today' }}
        value={{ ar: '4,350 ج.م', en: '4,350 EGP' }}
        note={{ ar: 'بعد الشحن والإعلانات', en: 'After shipping and ads' }}
      />
    </div>
  );
}
