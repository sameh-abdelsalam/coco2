import React, { useState } from 'react';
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
    orderNumber: '#ORD-98241',
    customerName: 'طارق عبد الله',
    customerEmail: 'tariq@example.com',
    total: 850,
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
<div data-state={presence.state} className="fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 font-['flat-jooza'] motion-backdrop z-[100] backdrop-blur-sm">
      <div className="bg-white rounded-surface border border-[#C5CED9] shadow-2xl max-w-xl w-full overflow-hidden motion-dialog" data-state={presence.state}>
        {/* Header */}
        <div className="p-5 border-b border-[#C5CED9] flex items-center justify-between bg-[#F1F4F7]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-icon bg-[#E5F5EB] border border-[#00A844]/30 flex items-center justify-center text-[#00A844]">
              <SiWhatsapp className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#17212F] font-['flat-jooza']">
                إرسال تأكيد الطلب عبر واتساب (WhatsApp Cloud API)
              </h3>
              <p className="text-[11px] text-[#526174]">
                تأكيد فوري للطلب {currentOrder.orderNumber} للعميل {currentOrder.customerName}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-icon bg-white hover:bg-[#F1F4F7] border border-[#C5CED9] flex items-center justify-center text-[#17212F] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5">
          {/* Order Snapshot Card */}
          <div className="bg-white border border-[#C5CED9] rounded-container p-4 flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-[10px] text-[#526174] font-bold uppercase">بيانات الطلب والعميل</span>
              <div className="text-xs font-bold text-[#17212F]">
                {currentOrder.orderNumber} • {currentOrder.customerName}
              </div>
              <div className="text-[11px] text-[#526174] flex items-center gap-1.5">
                <Phone className="w-3 h-3 text-[#00A844]" />
                <span>+966 55 123 4567</span>
              </div>
            </div>
            <div className="text-left">
              <span className="text-[10px] text-[#526174] font-bold uppercase block">قيمة الطلب</span>
              <span className="text-base font-bold text-[#00A844] block">
                {currentOrder.total} {currentOrder.currency}
              </span>
            </div>
          </div>

          {/* Template Selection */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-[#17212F] font-['flat-jooza'] block">
              اختيار قالب الرسالة المعتمد (Meta Verified Template)
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSelectedTemplate('order_confirm_v1')}
                className={`p-3 rounded-control border text-right transition cursor-pointer ${
                  selectedTemplate === 'order_confirm_v1'
                    ? 'border-[#00A844] bg-[#E5F5EB] text-[#17212F] font-bold'
                    : 'border-[#C5CED9] bg-white text-[#17212F] hover:bg-[#F1F4F7]'
                }`}
              >
                <div className="text-xs font-bold">تأكيد فوري مع رابط الشحن</div>
                <div className="text-[10px] text-[#526174] mt-0.5">قالب رسمي تفاعلي</div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedTemplate('order_confirm_v2')}
                className={`p-3 rounded-control border text-right transition cursor-pointer ${
                  selectedTemplate === 'order_confirm_v2'
                    ? 'border-[#00A844] bg-[#E5F5EB] text-[#17212F] font-bold'
                    : 'border-[#C5CED9] bg-white text-[#17212F] hover:bg-[#F1F4F7]'
                }`}
              >
                <div className="text-xs font-bold">تأكيد الدفع عند الاستلام</div>
                <div className="text-[10px] text-[#526174] mt-0.5">أزرار نعم / تعديل العنوان</div>
              </button>
            </div>
          </div>

          {/* Message Preview (WhatsApp Chat Bubble style) */}
          <div className="space-y-1.5">
            <span className="text-xs font-bold text-[#17212F] font-['flat-jooza'] block">
              معاينة الرسالة الحية على جهاز العميل:
            </span>
            <div className="bg-[#E5F5EB]/60 p-4 rounded-container border border-[#00A844]/30 text-xs text-[#17212F] leading-relaxed font-['flat-jooza'] relative shadow-xs">
              <p className="font-bold text-[#17212F] mb-1">
                مرحباً {currentOrder.customerName} 👋
              </p>
              <p>
                نشكرك على طلبك من <span className="font-bold text-[#007E33]">متجر النور</span>!
              </p>
              <p className="mt-1 text-[11px] bg-white/90 p-2 rounded-control border border-[#00A844]/20">
                📦 رقم الطلب: {currentOrder.orderNumber}<br />
                💰 الإجمالي: {currentOrder.total} {currentOrder.currency}<br />
                📍 التوصيل: الرياض - الملقا
              </p>
              <p className="mt-2 text-[11px] text-[#17212F]">
                لتأكيد الشحن الفوري الآن واصدار بوليصة التوصيل اضغط الزر أدناه:
              </p>
              <div className="mt-3 bg-white text-[#00A844] font-bold text-center py-2 rounded-control border border-[#C5CED9] shadow-2xs text-[11px]">
                ✅ تأكيد الطلب بنقرة واحدة
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-5 border-t border-[#C5CED9] bg-[#F1F4F7] flex items-center justify-between">
          <div className="flex items-center gap-2 text-[11px] text-[#526174]">
            <Sparkles className="w-3.5 h-3.5 text-[#00A844]" />
            <span>يتم التحديث آلياً عبر ال Webhook</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="text-xs font-bold text-[#526174] hover:text-[#17212F] px-4 py-2.5 rounded-control cursor-pointer"
            >
              إلغاء
            </button>
            <button
              onClick={handleSendWhatsApp}
              disabled={isLoading || isSent}
              className="bg-[#00A844] hover:bg-[#008F3A] text-white text-xs font-bold px-6 py-2.5 rounded-control transition shadow-md shadow-[#00A844]/25 flex items-center gap-2 font-['flat-jooza'] cursor-pointer disabled:opacity-50"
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
