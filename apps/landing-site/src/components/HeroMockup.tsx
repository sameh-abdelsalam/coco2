// Illustration beside the hero: a WhatsApp confirmation answered with its «تأكيد الطلب» button and a wallet transfer
// matched to its order by koko Pay.
import { motion } from 'motion/react';
import { CheckCircle2, Wallet } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';

export function HeroMockup() {
  return (
    <div className="relative w-full min-h-[420px] hidden lg:block bg-[#F4FBF7] border border-[#C8C8C8] overflow-hidden text-right">
      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.8 }}
        className="absolute top-10 right-10 bg-white p-6 shadow-xl w-80 border border-[#C8C8C8]"
      >
        <div className="flex items-center justify-between mb-5">
          <div className="text-sm flex items-center gap-2 text-[#333333]">
            <SiWhatsapp size={18} className="text-[#25D366]" /> تأكيد الطلب على واتساب
          </div>
          <span className="bg-[#DCFCE7] text-[#15803D] px-2 py-0.5 text-[11px]">تم التأكيد</span>
        </div>
        <div className="space-y-3">
          <div className="bg-[#F3F4F6] p-3 text-xs text-[#555555] leading-relaxed w-5/6">
            مرحبًا أحمد، تم تسجيل طلبك OR-10401 بمبلغ 850 ج.م.
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-center text-[#0F9D58]">
              <span className="bg-white py-1.5">تأكيد الطلب</span>
              <span className="bg-white py-1.5">إلغاء الطلب</span>
            </div>
          </div>
          <div className="flex justify-end">
            <div className="bg-[#D9F2E4] px-4 py-2 text-sm text-[#333333]">تأكيد الطلب</div>
          </div>
        </div>
      </motion.div>

      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.8, delay: 0.2 }}
        className="absolute bottom-10 left-10 bg-white p-6 shadow-xl w-72 border border-[#C8C8C8]"
      >
        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 bg-brand-soft flex items-center justify-center text-brand">
            <Wallet size={22} />
          </div>
          <div>
            <div className="text-sm text-[#333333]">تحويل مطابق</div>
            <div className="text-xs text-[#737373]">قرأه تطبيق koko Pay</div>
          </div>
        </div>
        <div className="bg-[#F4FBF7] p-3 text-xs leading-relaxed text-[#555555] border border-[#C8C8C8] space-y-1">
          <div>فودافون كاش: 300 ج.م</div>
          <div>الطلب OR-10402</div>
          <div className="flex items-center gap-1 text-[#15803D]">
            <CheckCircle2 size={14} /> مدفوع جزئيًا
          </div>
        </div>
      </motion.div>
    </div>
  );
}
