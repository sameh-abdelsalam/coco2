import { thumb } from '../../koko/images';
import React, { useCallback, useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, PackageSearch, ShoppingBag, Truck } from 'lucide-react';
import { KokoError } from '../../koko/client';
import { formatEGP } from '../../koko/money';
import { storeConfig } from '../../koko/store-data';
import type { TrackedOrder } from '../../koko/types';
import { lastOrder, trackOrder } from '../../services/orderService';
import { validateEgyptianPhone } from '../../utils/validation';
import { TransferBox } from './TransferBox';

interface OrderPageProps {
  /** Empty on /track: the customer types the order number too. */
  orderNumber: string;
  onNavigateHome: () => void;
  onNavigateProducts: () => void;
}

const REFRESH_MS = 10_000;

/** The order after checkout and "track my order": status, items, and the transfer step when needed. */
export const OrderPage: React.FC<OrderPageProps> = ({ orderNumber, onNavigateHome, onNavigateProducts }) => {
  const placed = orderNumber ? lastOrder(orderNumber) : null;
  const [number, setNumber] = useState(orderNumber);
  const [phone, setPhone] = useState(placed?.phone || '');
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [loading, setLoading] = useState(!!placed);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async (num: string, ph: string) => {
    try {
      setOrder(await trackOrder(num, ph));
      setError(null);
    } catch (err) {
      setOrder(null);
      if (err instanceof KokoError && err.status === 404) setError('لا يوجد طلب بهذا الرقم ورقم الهاتف.');
      else setError(err instanceof Error ? err.message : 'تعذر عرض الطلب الآن.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (placed) load(orderNumber, placed.phone);
    // Only when the page opens for a new number.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderNumber]);

  // While the transfer is awaited, the page follows the automatic check.
  useEffect(() => {
    if (!order?.awaitingTransfer) return;
    const timer = setInterval(() => load(order.orderNumber, phone), REFRESH_MS);
    return () => clearInterval(timer);
  }, [order?.awaitingTransfer, order?.orderNumber, phone, load]);

  const submitLookup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!number.trim()) return setError('اكتب رقم الطلب.');
    const check = validateEgyptianPhone(phone.trim());
    if (!check.isValid) return setError(check.errorMessage || 'رقم الهاتف غير صحيح');
    setLoading(true);
    load(number.trim().toUpperCase(), phone.trim());
  };

  const displayNumber = order?.orderNumber || orderNumber;
  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(displayNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Copy is a convenience only.
    }
  };

  // Accounts of the wallet: from the checkout answer, else from the store's payment apps.
  const wallet = storeConfig()?.payments.find((p) => p.name === order?.payment);
  const accounts = placed?.result.accounts || wallet?.accounts || [];

  return (
    <div dir="rtl" className="w-full min-h-screen pt-32 sm:pt-36 pb-20 px-4 sm:px-6 lg:px-8 max-w-[800px] mx-auto text-white">
      <div className="bg-[#171719]/90 backdrop-blur-md border border-white/[0.08] p-6 sm:p-10 rounded-3xl shadow-2xl text-center">
        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-[#d8f946]/10 border-2 border-[#d8f946] flex items-center justify-center mx-auto mb-6 shadow-xl shadow-[#d8f946]/20">
          {placed ? (
            <CheckCircle2 className="w-10 h-10 sm:w-12 sm:h-12 text-[#d8f946]" />
          ) : (
            <PackageSearch className="w-10 h-10 sm:w-12 sm:h-12 text-[#d8f946]" />
          )}
        </div>

        <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight mb-2">
          {placed ? 'تم استلام طلبك بنجاح!' : 'متابعة الطلب'}
        </h1>
        <p className="text-xs sm:text-sm text-neutral-400 mb-6">
          {placed
            ? placed.result.next === 'transfer'
              ? 'حوّل المبلغ المطلوب ثم اكتب رقم العملية لتأكيد الطلب'
              : 'شكراً لتسوقك معنا، سيصلك تأكيد الطلب على الواتساب'
            : 'اكتب رقم الطلب ورقم الهاتف المسجل في الطلب'}
        </p>

        {displayNumber && (
          <div className="inline-flex items-center gap-3 px-5 py-3 rounded-2xl bg-[#131314] border border-[#d8f946]/30 mb-8">
            <span className="text-xs text-neutral-400 font-semibold">رقم الطلب:</span>
            <span className="text-base sm:text-lg font-extrabold text-[#d8f946] tracking-wider" dir="ltr">
              {displayNumber}
            </span>
            <button
              onClick={copyNumber}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white transition-colors cursor-pointer mr-1"
              title="نسخ رقم الطلب"
            >
              {copied ? <Check className="w-4 h-4 text-[#d8f946]" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
        )}

        {!placed && !order && (
          <form onSubmit={submitLookup} className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6 text-right">
            {!orderNumber && (
              <input
                type="text"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                placeholder="رقم الطلب، مثل OR-10401"
                className="px-3 py-2.5 rounded-xl bg-[#121214] border border-white/10 text-white text-xs sm:text-sm placeholder:text-neutral-500 focus:outline-none focus:border-[#d8f946]"
              />
            )}
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01xxxxxxxxx"
              className={`px-3 py-2.5 rounded-xl bg-[#121214] border border-white/10 text-white text-xs sm:text-sm placeholder:text-neutral-500 focus:outline-none focus:border-[#d8f946] ${orderNumber ? 'sm:col-span-2' : ''}`}
            />
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2.5 rounded-xl bg-[#d8f946] hover:bg-[#c2e438] text-black font-bold text-xs sm:text-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              عرض الطلب
            </button>
          </form>
        )}

        {error && <p className="text-xs text-red-400 mb-4">{error}</p>}

        {loading ? (
          <div className="py-8 text-center text-sm text-neutral-400">جاري تحميل تفاصيل الطلب...</div>
        ) : order ? (
          <div className="space-y-6 text-right">
            {order.awaitingTransfer && (
              <TransferBox
                orderNumber={order.orderNumber}
                phone={phone}
                amount={order.payNow || placed?.result.payNow || 0}
                accounts={accounts}
                paymentName={order.payment}
                transferBy={placed?.result.transferBy}
                onSent={() => load(order.orderNumber, phone)}
              />
            )}

            <div className="p-5 rounded-2xl bg-[#131314] border border-white/5 space-y-3">
              <h3 className="text-sm font-bold text-[#d8f946] border-b border-white/5 pb-2 flex items-center gap-2">
                <Truck className="w-4 h-4" />
                <span>حالة الطلب والدفع:</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm text-neutral-300">
                <div>الحالة: <span className="font-semibold text-white">{order.statusLabel}</span></div>
                <div>تاريخ الطلب: <span className="font-semibold text-white">{order.date}</span></div>
                <div>طريقة الدفع: <span className="font-semibold text-white">{order.payment}</span></div>
                <div>الإجمالي النهائي: <span className="font-extrabold text-[#d8f946]">{formatEGP(order.total)}</span></div>
                {order.trackingNumber && (
                  <div>رقم الشحنة: <span className="font-semibold text-white" dir="ltr">{order.trackingNumber}</span></div>
                )}
              </div>
            </div>

            {order.items.length > 0 && (
              <div className="p-5 rounded-2xl bg-[#131314] border border-white/5 space-y-3">
                <h3 className="text-sm font-bold text-[#d8f946] border-b border-white/5 pb-2 flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4" />
                  <span>المنتجات المطلوبة:</span>
                </h3>
                <div className="space-y-2.5">
                  {order.items.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.02] border border-white/5 text-xs sm:text-sm">
                      <div className="flex items-center gap-3">
                        {item.image && <img src={thumb(item.image)} alt="" loading="lazy" decoding="async" className="w-10 h-12 object-cover rounded-lg bg-neutral-900" />}
                        <div>
                          <div className="font-bold text-white">{item.name}</div>
                          {item.variant && <div className="text-[11px] text-neutral-400">الاختيار: {item.variant}</div>}
                        </div>
                      </div>
                      <div className="text-left font-semibold text-neutral-200">
                        {item.quantity} × {formatEGP(item.unitPrice)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}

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
