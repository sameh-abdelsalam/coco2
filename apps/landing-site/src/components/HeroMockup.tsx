// Illustration beside the hero: the official WhatsApp confirmation (coco_order_confirm: confirm, cancel)
// answered with «تأكيد الطلب», and a wallet transfer matched to its order by CoCo Pay. Dark glass look.
import { motion } from 'motion/react';
import { CheckCircle2, CheckCheck, Wallet } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { useLang } from '../i18n';

const glass = 'border border-white/15 bg-white/[0.07] backdrop-blur-xl shadow-2xl shadow-black/40';

export function HeroMockup() {
  const { t } = useLang();
  return (
    <div className="relative w-full min-h-[440px] hidden lg:block overflow-hidden text-start">
      <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.8 }} className={`absolute top-6 right-6 w-[22rem] p-5 ${glass}`}>
        <div className="flex items-center justify-between mb-4">
          <div className="text-sm flex items-center gap-2 text-white">
            <SiWhatsapp size={18} className="text-[#25D366]" /> {t({ ar: 'تأكيد الطلب على واتساب', en: 'Order confirmation on WhatsApp' })}
          </div>
          <span className="bg-brand/20 border border-brand/40 text-[#4ADE80] px-2.5 py-0.5 text-[11px]">{t({ ar: 'تم التأكيد', en: 'Confirmed' })}</span>
        </div>
        <div className="space-y-3">
          <div className="bg-white/[0.06] border border-white/10 p-3 text-xs text-white/80 leading-relaxed w-[90%]">
            {t({ ar: 'أهلًا أحمد، طلبك OR-10401 بمبلغ 850 ج.م اتسجل', en: 'Hello Ahmed, your order OR-10401 for 850 EGP is placed' })}
            <div className="mt-3 grid grid-cols-2 gap-1.5 text-center text-[#4ADE80]">
              <span className="bg-white/[0.06] border border-white/10 py-1.5">{t({ ar: 'تأكيد الطلب', en: 'Confirm order' })}</span>
              <span className="bg-white/[0.06] border border-white/10 py-1.5">{t({ ar: 'إلغاء الطلب', en: 'Cancel order' })}</span>
            </div>
          </div>
          <div className="flex justify-end">
            <div className="bg-brand/80 px-4 py-2 text-sm text-white flex items-center gap-1.5">
              {t({ ar: 'تأكيد الطلب', en: 'Confirm order' })} <CheckCheck size={14} className="text-white/80" />
            </div>
          </div>
        </div>
      </motion.div>

      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.8, delay: 0.2 }}
        className={`absolute bottom-6 left-6 w-72 p-5 ${glass}`}
      >
        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 bg-brand/20 border border-brand/40 flex items-center justify-center text-[#4ADE80]">
            <Wallet size={22} />
          </div>
          <div>
            <div className="text-sm text-white">{t({ ar: 'تحويل مطابق', en: 'Matched transfer' })}</div>
            <div className="text-xs text-white/60">{t({ ar: 'قرأه تطبيق CoCo Pay', en: 'Read by the CoCo Pay app' })}</div>
          </div>
        </div>
        <div className="bg-white/[0.06] border border-white/10 p-3 text-xs leading-relaxed text-white/80 space-y-1">
          <div>{t({ ar: 'فودافون كاش: 300 ج.م', en: 'Vodafone Cash: 300 EGP' })}</div>
          <div>{t({ ar: 'الطلب OR-10402', en: 'Order OR-10402' })}</div>
          <div className="flex items-center gap-1 text-[#4ADE80]">
            <CheckCircle2 size={14} /> {t({ ar: 'مدفوع جزئيًا', en: 'Partly paid' })}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
