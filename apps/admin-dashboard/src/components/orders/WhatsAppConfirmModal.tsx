import React, { useState } from 'react';
import { formatMoney } from '@/lib/money';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import {
  Send,
  CheckCircle2,
  Phone,
  Sparkles,
  X,
} from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import type { LiveOrder } from '@/types';

interface WhatsAppConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  order?: LiveOrder | null;
}

export const WhatsAppConfirmModal: React.FC<WhatsAppConfirmModalProps> = ({
  isOpen,
  onClose,
  order,
}) => {
  const [selectedTemplate, setSelectedTemplate] = useState('order_confirm_v1');
  const [isSent, setIsSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const presence = usePresence(isOpen);
  if (!presence.mounted) return null;

  const currentOrder = order || {
    id: 'ord_sample',
    orderNumber: 'OR-10412',
    customerName: 'محمد عبد الرحمن',
    customerEmail: '01001234567',
    total: 1060,
    currency: 'ج.م',
    itemsCount: 3,
    status: 'pending',
    paymentStatus: 'pending',
    createdAt: 'الآن',
  };

  const handleSendWhatsApp = () => {
    setIsLoading(true);
    setTimeout(() => {
      setIsLoading(false);
      setIsSent(true);
      setTimeout(() => {
        setIsSent(false);
        onClose();
      }, 1600);
    }, 700);
  };

  return (
    <ModalOverlay>
<div data-state={presence.state} className="fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 motion-backdrop z-[100] backdrop-blur-sm">
      <div className="bg-white rounded-surface border border-[#E6E6E6] shadow-2xl max-w-xl w-full overflow-hidden motion-dialog" data-state={presence.state}>
        {/* Header */}
        <div className="p-5 border-b border-[#E6E6E6] flex items-center justify-between bg-[#EEEBFF]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-icon bg-[#EEEBFF] border border-[#3A0CF0]/30 flex items-center justify-center text-[#3A0CF0]">
              <SiWhatsapp className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#333333]">
                إرسال تأكيد الطلب عبر واتساب (WhatsApp Cloud API)
              </h3>
              <p className="text-[12.5px] text-[#555555]">
                تأكيد فوري للطلب {currentOrder.orderNumber} للعميل {currentOrder.customerName}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-icon bg-white hover:bg-[#EEEBFF] border border-[#E6E6E6] flex items-center justify-center text-[#333333] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5">
          {/* Order Snapshot Card */}
          <div className="bg-white border border-[#E6E6E6] rounded-container p-4 flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-[11.5px] text-[#555555] font-bold uppercase">بيانات الطلب والعميل</span>
              <div className="text-xs font-bold text-[#333333]">
                {currentOrder.orderNumber} • {currentOrder.customerName}
              </div>
              <div className="text-[12.5px] text-[#555555] flex items-center gap-1.5">
                <Phone className="w-3 h-3 text-[#3A0CF0]" />
                <span dir="ltr">{currentOrder.customerEmail}</span>
              </div>
            </div>
            <div className="text-left">
              <span className="text-[11.5px] text-[#555555] font-bold uppercase block">قيمة الطلب</span>
              <span className="text-base font-bold text-[#3A0CF0] block">
                {currentOrder.total} {currentOrder.currency}
              </span>
            </div>
          </div>

          {/* Template Selection */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-[#333333] block">
              اختيار قالب الرسالة المعتمد (Meta Verified Template)
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSelectedTemplate('order_confirm_v1')}
                className={`p-3 rounded-control border text-right transition cursor-pointer ${
                  selectedTemplate === 'order_confirm_v1'
                    ? 'border-[#3A0CF0] bg-[#EEEBFF] text-[#333333] font-bold'
                    : 'border-[#E6E6E6] bg-white text-[#333333] hover:bg-[#EEEBFF]'
                }`}
              >
                <div className="text-xs font-bold">تأكيد فوري مع رابط الشحن</div>
                <div className="text-[11.5px] text-[#555555] mt-0.5">قالب رسمي تفاعلي</div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedTemplate('order_confirm_v2')}
                className={`p-3 rounded-control border text-right transition cursor-pointer ${
                  selectedTemplate === 'order_confirm_v2'
                    ? 'border-[#3A0CF0] bg-[#EEEBFF] text-[#333333] font-bold'
                    : 'border-[#E6E6E6] bg-white text-[#333333] hover:bg-[#EEEBFF]'
                }`}
              >
                <div className="text-xs font-bold">تأكيد الدفع عند الاستلام</div>
                <div className="text-[11.5px] text-[#555555] mt-0.5">أزرار نعم / تعديل العنوان</div>
              </button>
            </div>
          </div>

          {/* Message Preview (WhatsApp Chat Bubble style) */}
          <div className="space-y-1.5">
            <span className="text-xs font-bold text-[#333333] block">
              معاينة الرسالة الحية على جهاز العميل:
            </span>
            <div className="bg-[#EEEBFF]/60 p-4 rounded-container border border-[#3A0CF0]/30 text-xs text-[#333333] leading-relaxed relative shadow-xs">
              <p className="font-bold text-[#333333] mb-1">
                مرحبًا {currentOrder.customerName}
              </p>
              <p>
                نشكرك على طلبك من <span className="font-bold text-[#2A06C4]">متجر النور</span>!
              </p>
              <p className="mt-1 text-[12.5px] bg-white/90 p-2 rounded-control border border-[#3A0CF0]/20">
                رقم الطلب: {currentOrder.orderNumber}<br />
                الإجمالي: {formatMoney(currentOrder.total)}
              </p>
              <p className="mt-2 text-[12.5px] text-[#333333]">
                لتأكيد الشحن الفوري الآن واصدار بوليصة التوصيل اضغط الزر أدناه:
              </p>
              <div className="mt-3 bg-white text-[#3A0CF0] font-bold text-center py-2 rounded-control border border-[#E6E6E6] shadow-2xs text-[12.5px]">
                تأكيد الطلب بنقرة واحدة
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-5 border-t border-[#E6E6E6] bg-[#EEEBFF] flex items-center justify-between">
          <div className="flex items-center gap-2 text-[12.5px] text-[#555555]">
            <Sparkles className="w-3.5 h-3.5 text-[#3A0CF0]" />
            <span>يتم التحديث آلياً عبر ال Webhook</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="text-xs font-bold text-[#555555] hover:text-[#333333] px-4 py-2.5 rounded-control cursor-pointer"
            >
              إلغاء
            </button>
            <button
              onClick={handleSendWhatsApp}
              disabled={isLoading || isSent}
              className="bg-[#3A0CF0] hover:bg-[#2A06C4] text-white text-xs font-bold px-6 py-2.5 rounded-control transition shadow-md shadow-[#3A0CF0]/25 flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSent ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>تم الإرسال بنجاح!</span>
                </>
              ) : isLoading ? (
                <>
                  <DotsSpinner />
                  <span>جارٍ الإرسال...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>إرسال الرسالة الآن</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
</ModalOverlay>
  );
};
