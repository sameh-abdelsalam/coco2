import React, { useState } from 'react';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { Truck, CheckCircle2, X, Download, Package } from 'lucide-react';
import { usePresence } from '@/hooks/use-presence';

interface ShippingCarriersModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ShippingCarriersModal: React.FC<ShippingCarriersModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [selectedCarrier, setSelectedCarrier] = useState('bosta');
  const [isGenerating, setIsGenerating] = useState(false);
  const [done, setDone] = useState(false);

  const presence = usePresence(isOpen);
  if (!presence.mounted) return null;

  const handleGenerateAWBs = () => {
    setIsGenerating(true);
    setTimeout(() => {
      setIsGenerating(false);
      setDone(true);
      setTimeout(() => {
        setDone(false);
        onClose();
      }, 1500);
    }, 800);
  };

  return (
    <ModalOverlay>
<div data-state={presence.state} className="fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 motion-backdrop z-[100] backdrop-blur-sm">
      <div className="bg-white rounded-surface border border-[#E2E5EB] shadow-2xl max-w-lg w-full overflow-hidden motion-dialog" data-state={presence.state}>
        {/* Header */}
        <div className="p-5 border-b border-[#E2E5EB] flex items-center justify-between bg-[#F1F5F9]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-icon bg-[#FFF0F0] border border-[#E60000]/30 flex items-center justify-center text-[#E60000]">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1E2022]">
                شركات الشحن وتوليد البوالص (AWB Engine)
              </h3>
              <p className="text-[11px] text-[#64748B]">
                إصدار بوالص الشحن المجمعة ومزامنة كود التتبع
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-icon bg-white hover:bg-[#F1F5F9] border border-[#E2E5EB] flex items-center justify-center text-[#1E2022] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-bold text-[#1E2022] block">
              اختيار شركة الشحن للطلبات المعلقة (12 طلب جاهز):
            </label>
            <div className="grid grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setSelectedCarrier('bosta')}
                className={`p-3 rounded-control border text-center transition cursor-pointer ${
                  selectedCarrier === 'bosta'
                    ? 'border-[#E60000] bg-[#FFF0F0] text-[#1E2022] font-bold'
                    : 'border-[#E2E5EB] bg-white text-[#1E2022] hover:bg-[#F1F5F9]'
                }`}
              >
                <Package className="w-5 h-5 mx-auto mb-1 text-[#E60000]" />
                <span className="text-xs font-bold block">بوسطة</span>
                <span className="text-[10px] text-[#64748B]">Bosta</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedCarrier('aramex')}
                className={`p-3 rounded-control border text-center transition cursor-pointer ${
                  selectedCarrier === 'aramex'
                    ? 'border-[#E60000] bg-[#FFF0F0] text-[#1E2022] font-bold'
                    : 'border-[#E2E5EB] bg-white text-[#1E2022] hover:bg-[#F1F5F9]'
                }`}
              >
                <Truck className="w-5 h-5 mx-auto mb-1 text-[#E60000]" />
                <span className="text-xs font-bold block">أرامكس</span>
                <span className="text-[10px] text-[#64748B]">Aramex</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedCarrier('smsa')}
                className={`p-3 rounded-control border text-center transition cursor-pointer ${
                  selectedCarrier === 'smsa'
                    ? 'border-[#E60000] bg-[#FFF0F0] text-[#1E2022] font-bold'
                    : 'border-[#E2E5EB] bg-white text-[#1E2022] hover:bg-[#F1F5F9]'
                }`}
              >
                <Package className="w-5 h-5 mx-auto mb-1 text-[#E60000]" />
                <span className="text-xs font-bold block">سمسا</span>
                <span className="text-[10px] text-[#64748B]">SMSA</span>
              </button>
            </div>
          </div>

          <div className="bg-[#F1F5F9] border border-[#E2E5EB] rounded-container p-4 text-xs space-y-2 text-[#1E2022] leading-relaxed">
            <div className="flex justify-between font-bold text-[#1E2022]">
              <span>عدد الطلبات المحددة:</span>
              <span className="text-[#BD0000]">12 طلب</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">نوع البوليصة:</span>
              <span>ملف مجمع PDF جاهز للطباعة (4x6 Thermal)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">تحديث الحالة:</span>
              <span>تحويل آلي إلى (خرج للتوصيل)</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-5 border-t border-[#E2E5EB] bg-[#F1F5F9] flex items-center justify-between">
          <button
            onClick={onClose}
            className="text-xs font-bold text-[#64748B] hover:text-[#1E2022] px-4 py-2 cursor-pointer"
          >
            إلغاء
          </button>
          <button
            onClick={handleGenerateAWBs}
            disabled={isGenerating || done}
            className="bg-[#E60000] hover:bg-[#BD0000] text-white text-xs font-bold px-5 py-2.5 rounded-control transition shadow-md shadow-[#E60000]/25 flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {done ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>تم توليد 12 بوليصة بنجاح!</span>
              </>
            ) : isGenerating ? (
              <>
                <DotsSpinner />
                <span>جارٍ توليد البوالص...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>توليد وتحميل البوالص (PDF)</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
</ModalOverlay>
  );
};
