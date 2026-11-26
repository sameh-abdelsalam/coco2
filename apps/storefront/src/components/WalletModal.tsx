import React, { useState } from 'react';
import { X, Check, ShoppingBag, ArrowRight, ShieldCheck, Truck, PhoneCall, CreditCard } from 'lucide-react';

interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  connectedAccount: string | null;
  onConnect: (account: string) => void;
  onDisconnect: () => void;
}

export const WalletModal: React.FC<WalletModalProps> = ({
  isOpen,
  onClose,
  connectedAccount,
  onConnect,
  onDisconnect,
}) => {
  const [connectingMethod, setConnectingMethod] = useState<string | null>(null);

  if (!isOpen) return null;

  const paymentMethods = [
    {
      id: 'cod',
      name: 'الدفع عند الاستلام (COD)',
      subtitle: 'ادفع عند وصول مندوب الشحن بعد معاينة القطعة',
      tag: 'معاينة واستلام',
      icon: (
        <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300">
          <Truck className="w-4 h-4" />
        </div>
      ),
    },
    {
      id: 'wallet',
      name: 'الدفع عن طريق بوابة الدفع بالمحفظة الإلكترونية',
      subtitle: 'فودافون كاش، أورنج، اتصالات، إنستاباي',
      tag: 'تحويل مباشر',
      icon: (
        <div className="w-8 h-8 rounded-full bg-[#d8f946]/20 border border-[#d8f946]/40 flex items-center justify-center text-[#d8f946] font-bold text-xs">
          W
        </div>
      ),
      popular: true,
    },
  ];

  const handleSelectMethod = (name: string) => {
    setConnectingMethod(name);
    setTimeout(() => {
      onConnect('أوردر #EGY-8924');
      setConnectingMethod(null);
      onClose();
    }, 700);
  };

  return (
    <div 
      id="wallet-modal-overlay" 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md transition-opacity"
      onClick={onClose}
    >
      <div 
        id="wallet-modal-card"
        className="w-full max-w-md bg-[#18181a] border border-white/10 rounded-3xl p-6 shadow-2xl relative overflow-hidden max-h-[90dvh] overflow-y-auto scrollbar-thin"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[#d8f946]/10 flex items-center justify-center text-[#d8f946]">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-white font-semibold text-base">
                {connectedAccount ? 'حالة الطلب والأوردر' : 'طرق الدفع والطلب السريع'}
              </h3>
              <p className="text-neutral-400 text-xs">
                {connectedAccount ? 'تم تسجيل طلبك بنجاح لدى EGY Order' : 'اختار وسيلة الدفع أو طريقة الشحن المفضلة ليك'}
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-neutral-400 hover:text-white transition-colors cursor-pointer"
            aria-label="إغلاق النافذة"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {connectedAccount ? (
          <div className="mt-5 space-y-4">
            <div className="bg-[#121213] rounded-2xl p-4 border border-white/5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-neutral-400">رقم الأوردر</span>
                <span className="text-xs text-emerald-400 flex items-center gap-1 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  قيد التجهيز والشحن
                </span>
              </div>
              <div className="font-mono text-sm text-white font-medium break-all">
                {connectedAccount}
              </div>
              <div className="mt-3 pt-3 border-t border-white/5 flex items-center justify-between text-xs text-neutral-400">
                <span>مدة التوصيل المتوقعة:</span>
                <span className="text-[#d8f946] font-semibold text-xs">خلال ٢٤ - ٤٨ ساعة</span>
              </div>
            </div>

            <button
              onClick={() => {
                onDisconnect();
                onClose();
              }}
              className="w-full py-2.5 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-white/10 text-xs font-semibold tracking-wide transition-colors cursor-pointer"
            >
              إلغاء أو عمل طلب جديد
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            {paymentMethods.map((method) => (
              <button
                key={method.id}
                onClick={() => handleSelectMethod(method.name)}
                disabled={connectingMethod !== null}
                className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.05] hover:border-[#d8f946]/40 transition-all text-right rtl:text-right cursor-pointer group disabled:opacity-50"
              >
                <div className="flex items-center gap-3">
                  {method.icon}
                  <div>
                    <div className="text-xs sm:text-[13px] font-medium text-white flex items-center gap-2">
                      <span>{method.name}</span>
                      {method.popular && (
                        <span className="text-[9px] bg-[#d8f946]/15 text-[#d8f946] px-2 py-0.5 rounded-full font-semibold">
                          {method.tag}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-400 mt-0.5">
                      {method.subtitle}
                    </p>
                  </div>
                </div>
                {connectingMethod === method.name ? (
                  <span className="text-xs text-[#d8f946] whitespace-nowrap">جاري التأكيد...</span>
                ) : (
                  <ArrowRight className="w-4 h-4 text-neutral-500 group-hover:text-white transition-colors rtl:rotate-180 group-hover:rtl:-translate-x-0.5 shrink-0" />
                )}
              </button>
            ))}

            <div className="flex items-center justify-center gap-2 text-[11px] text-neutral-400 text-center pt-3 border-t border-white/5 mt-3">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>معاينة قبل الاستلام + استبدال مجاني خلال ١٤ يوم</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
