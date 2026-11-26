import React, { useState, useEffect } from 'react';
import { CheckCircle2, ShoppingBag, Truck, CreditCard, Copy, Check, ArrowRight } from 'lucide-react';
import { fetchOrderDetailsFromBackend } from '../services/orderService';
import { getLiveStoreSettings } from '../services/settingsService';

interface OrderSuccessPageProps {
  orderIdOrNumber: string;
  onNavigateHome: () => void;
  onNavigateProducts: () => void;
}

export const OrderSuccessPage: React.FC<OrderSuccessPageProps> = ({
  orderIdOrNumber,
  onNavigateHome,
  onNavigateProducts,
}) => {
  const [orderDetails, setOrderDetails] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const storeSettings = getLiveStoreSettings();

  useEffect(() => {
    window.scrollTo(0, 0);
    let isMounted = true;
    
    if (orderIdOrNumber) {
      setLoading(true);
      fetchOrderDetailsFromBackend(orderIdOrNumber).then((data) => {
        if (isMounted) {
          setOrderDetails(data);
          setLoading(false);
        }
      });
    } else {
      setLoading(false);
    }

    return () => {
      isMounted = false;
    };
  }, [orderIdOrNumber]);

  const handleCopyOrderNumber = () => {
    const num = orderDetails?.orderNumber || orderIdOrNumber;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(num);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const displayOrderNumber = orderDetails?.orderNumber || orderIdOrNumber;

  return (
    <div dir="rtl" className="w-full min-h-screen pt-32 sm:pt-36 pb-20 px-4 sm:px-6 lg:px-8 max-w-[800px] mx-auto text-white">
      <div className="bg-[#171719]/90 backdrop-blur-md border border-white/[0.08] p-6 sm:p-10 rounded-3xl shadow-2xl text-center">
        
        {/* Success Icon Badge */}
        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-[#d8f946]/10 border-2 border-[#d8f946] flex items-center justify-center mx-auto mb-6 shadow-xl shadow-[#d8f946]/20">
          <CheckCircle2 className="w-10 h-10 sm:w-12 sm:h-12 text-[#d8f946]" />
        </div>

        <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight mb-2">
          تم استلام طلبك بنجاح!
        </h1>
        <p className="text-xs sm:text-sm text-neutral-400 mb-6">
          شكراً لتسوقك معنا، تم تسجيل الطلب وجاري تجهيزه للشحن فوراً
        </p>

        {/* Order Number Box */}
        <div className="inline-flex items-center gap-3 px-5 py-3 rounded-2xl bg-[#131314] border border-[#d8f946]/30 mb-8">
          <span className="text-xs text-neutral-400 font-semibold">رقم الطلب:</span>
          <span className="text-base sm:text-lg font-extrabold text-[#d8f946] dir-ltr tracking-wider">
            {displayOrderNumber}
          </span>
          <button
            onClick={handleCopyOrderNumber}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white transition-colors cursor-pointer mr-1"
            title="نسخ رقم الطلب"
          >
            {copied ? <Check className="w-4 h-4 text-[#d8f946]" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>

        {loading ? (
          <div className="py-8 text-center text-sm text-neutral-400">جاري تحميل تفاصيل الطلب...</div>
        ) : orderDetails ? (
          <div className="space-y-6 text-right">
            {/* Customer & Delivery Summary */}
            <div className="p-5 rounded-2xl bg-[#131314] border border-white/5 space-y-3">
              <h3 className="text-sm font-bold text-[#d8f946] border-b border-white/5 pb-2 flex items-center gap-2">
                <Truck className="w-4 h-4" />
                <span>تفاصيل التوصيل والدفع:</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm text-neutral-300">
                <div>الاسم: <span className="font-semibold text-white">{orderDetails.customerName}</span></div>
                <div>رقم الهاتف: <span className="font-semibold text-white">{orderDetails.customerPhone}</span></div>
                <div>المحافظة: <span className="font-semibold text-white">{orderDetails.governorate}</span></div>
                <div>العنوان: <span className="font-semibold text-white">{orderDetails.address}</span></div>
                <div>طريقة الدفع: <span className="font-semibold text-white">{orderDetails.paymentMethod === 'wallet' ? 'محفظة إلكترونية' : 'الدفع عند الاستلام (COD)'}</span></div>
                <div>الإجمالي النهائي: <span className="font-extrabold text-[#d8f946]">{orderDetails.grandTotal} ج.م</span></div>
              </div>
            </div>

            {/* Items Summary */}
            {orderDetails.items && orderDetails.items.length > 0 && (
              <div className="p-5 rounded-2xl bg-[#131314] border border-white/5 space-y-3">
                <h3 className="text-sm font-bold text-[#d8f946] border-b border-white/5 pb-2 flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4" />
                  <span>المنتجات المطلوبة:</span>
                </h3>
                <div className="space-y-2.5">
                  {orderDetails.items.map((item: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.02] border border-white/5 text-xs sm:text-sm">
                      <div className="flex items-center gap-3">
                        {item.thumbnail && (
                          <img src={item.thumbnail} alt="" className="w-10 h-12 object-cover rounded-lg bg-neutral-900" />
                        )}
                        <div>
                          <div className="font-bold text-white">{item.productTitle || item.title || 'منتج'}</div>
                          <div className="text-[11px] text-neutral-400">
                            {item.selectedSize && `المقاس: ${item.selectedSize}`} {item.selectedColorName && `| اللون: ${item.selectedColorName}`}
                          </div>
                        </div>
                      </div>
                      <div className="text-left font-semibold text-neutral-200">
                        {item.quantity} × {item.unitPrice || item.price} ج.م
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}

        {/* Action CTAs */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-8 pt-6 border-t border-white/[0.08]">
          <button
            onClick={onNavigateProducts}
            className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#d8f946] hover:bg-[#c2e438] text-black font-extrabold text-sm transition-all shadow-xl shadow-[#d8f946]/20 cursor-pointer"
          >
            متابعة التسوق
          </button>
          <button
            onClick={onNavigateHome}
            className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white/5 hover:bg-white/10 text-white font-bold text-sm transition-all border border-white/10 cursor-pointer"
          >
            العودة للرئيسية
          </button>
        </div>

      </div>
    </div>
  );
};
