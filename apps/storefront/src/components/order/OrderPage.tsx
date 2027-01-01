import { thumb } from '../../coco/images';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, Copy, Loader2, PackageSearch, ShoppingBag, Smartphone, Truck } from 'lucide-react';
import { CocoError } from '../../coco/client';
import { follow } from '../../coco/live';
import { formatEGP } from '../../coco/money';
import type { TrackedOrder } from '../../coco/types';
import { lastOrder, trackOrder } from '../../services/orderService';
import { latinDigits } from '../../utils/latin-digits';
import { showOrderDate } from '../../utils/order-date';
import { normalizeEgyptianPhone, normalizeOrderNumber } from '../../utils/validation';
import { safePayUrl } from '../../utils/safe-url';

interface OrderPageProps {
  /** Empty on /track: the customer types the order number too. */
  orderNumber: string;
  onNavigateHome: () => void;
  onNavigateProducts: () => void;
}

/** How often the page looks by itself while its live connection is not open. */
const REFRESH_MS = 15_000;

/** The order after checkout and "track my order": status, items, and the transfer step when needed. */
export const OrderPage: React.FC<OrderPageProps> = ({ orderNumber, onNavigateHome, onNavigateProducts }) => {
  const placed = orderNumber ? lastOrder(orderNumber) : null;
  const [number, setNumber] = useState(orderNumber);
  const [phone, setPhone] = useState(placed?.phone || '');
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  // A page opened with its order number (after checkout, or from the «تابع طلبك» WhatsApp button)
  // shows the order at once: the number alone is enough (owner, 2026-12-02).
  const [loading, setLoading] = useState(!!orderNumber);
  const [error, setError] = useState<string | null>(null);
  // Set when a lookup by the page's order number failed: the customer may try again from the form.
  const [autoFailed, setAutoFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  // A background refresh (the automatic check) keeps the last shown order when it fails; the next
  // tick tries again. A lookup the page itself started the same way (after the reference was sent)
  // behaves the same, so a network blip never hides the order the customer is looking at.
  const load = useCallback(async (num: string, ph: string, background = false) => {
    try {
      setOrder(await trackOrder(num, ph));
      setError(null);
      setAutoFailed(false);
    } catch (err) {
      if (background) return;
      setOrder(null);
      setAutoFailed(true);
      if (err instanceof CocoError && err.status === 404) setError('لا يوجد طلب بهذا الرقم ورقم الهاتف.');
      else setError(err instanceof Error ? err.message : 'تعذر عرض الطلب الآن.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (orderNumber) load(orderNumber, placed?.phone || '');
    // Only when the page opens for a new number.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderNumber]);

  // The page follows its order live: the payment's confirmation, the shipping steps.
  const shown = order?.orderNumber;
  const phoneNow = useRef(phone);
  phoneNow.current = phone;
  useEffect(() => {
    if (!shown) return;
    return follow(`/orders/${encodeURIComponent(shown)}`, () => load(shown, normalizeEgyptianPhone(phoneNow.current), true), REFRESH_MS);
  }, [shown, load]);

  const submitLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const num = number.trim();
    const ph = normalizeEgyptianPhone(phone);
    if (num) {
      setLoading(true);
      return load(normalizeOrderNumber(num), ph);
    }
    setError('اكتب رقم الطلب كما وصلك في رسالة الواتساب.');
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

  // A transfer order is not "done" until the payment is confirmed (owner, 2026-12-02).
  const transferState = order?.transferState;
  const pendingTransfer = order ? transferState !== undefined && transferState !== 'paid' : placed?.result.next === 'transfer';
  const transferAmount = order?.payNow || placed?.result.payNow || 0;
  const payUrl = order?.payUrl || placed?.result.payUrl;

  return (
    <div dir="rtl" className="w-full min-h-screen pt-32 sm:pt-36 pb-20 px-4 sm:px-6 lg:px-8 max-w-[800px] mx-auto text-(--coco-text)">
      <div className="bg-(--coco-surface) border border-(--coco-line) p-6 sm:p-10 rounded-3xl shadow-2xl text-center">
        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-(--coco-accent)/10 border-2 border-(--coco-accent) flex items-center justify-center mx-auto mb-6 shadow-xl shadow-(color:--coco-accent)/20">
          {pendingTransfer ? (
            <Smartphone className="w-10 h-10 sm:w-12 sm:h-12 text-(--coco-accent)" />
          ) : placed || order ? (
            <CheckCircle2 className="w-10 h-10 sm:w-12 sm:h-12 text-(--coco-accent)" />
          ) : (
            <PackageSearch className="w-10 h-10 sm:w-12 sm:h-12 text-(--coco-accent)" />
          )}
        </div>

        <h1 className="text-2xl sm:text-4xl font-extrabold text-(--coco-text) tracking-tight mb-2">
          {pendingTransfer ? 'باقي خطوة واحدة لتأكيد طلبك' : placed ? 'تم استلام طلبك بنجاح!' : 'متابعة الطلب'}
        </h1>
        <p className="text-xs sm:text-sm text-(--coco-muted) mb-6">
          {pendingTransfer
            ? 'حوّل المبلغ المطلوب ثم اكتب آخر أرقامه في صفحة الدفع لتأكيد الطلب'
            : placed
              ? 'شكرًا لتسوقك معنا، سيتواصل المتجر معك لتأكيد الطلب'
              : 'اكتب رقم الطلب، ومعه رقم الهاتف لعرض صفحة الدفع'}
        </p>

        {displayNumber && (
          <div className="inline-flex items-center gap-3 px-5 py-3 rounded-2xl bg-(--coco-surface-2) border border-(--coco-accent)/30 mb-8">
            <span className="text-xs text-(--coco-muted) font-semibold">رقم الطلب:</span>
            <span className="text-base sm:text-lg font-extrabold text-(--coco-accent) tracking-wider" dir="ltr">
              {displayNumber}
            </span>
            <button
              onClick={copyNumber}
              className="p-1.5 rounded-lg bg-(--coco-soft) hover:bg-(--coco-soft-2) text-(--coco-text-2) hover:text-(--coco-text) transition-colors cursor-pointer mr-1"
              title="نسخ رقم الطلب"
              aria-label="نسخ رقم الطلب"
            >
              {copied ? <Check className="w-4 h-4 text-(--coco-accent)" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
        )}

        {!order && (!placed || autoFailed) && (
          <form onSubmit={submitLookup} className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6 text-right">
            {!orderNumber && (
              <input
                type="text"
                value={number}
                onChange={(e) => setNumber(latinDigits(e.target.value))}
                placeholder="رقم الطلب، مثل OR-10401"
                aria-label="رقم الطلب"
                autoComplete="off"
                dir="ltr"
                className="px-3 py-2.5 rounded-xl bg-(--coco-surface-2) border border-(--coco-line) text-(--coco-text) text-xs sm:text-sm placeholder:text-(--coco-faint) focus:outline-none focus:border-(--coco-accent)"
              />
            )}
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(latinDigits(e.target.value))}
              placeholder="01xxxxxxxxx"
              aria-label="رقم الهاتف"
              autoComplete="tel"
              inputMode="tel"
              dir="ltr"
              className={`px-3 py-2.5 rounded-xl bg-(--coco-surface-2) border border-(--coco-line) text-(--coco-text) text-xs sm:text-sm placeholder:text-(--coco-faint) focus:outline-none focus:border-(--coco-accent) ${orderNumber ? 'sm:col-span-2' : ''}`}
            />
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2.5 rounded-xl bg-(--coco-accent) hover:bg-(--coco-accent-hover) text-(--coco-accent-ink) font-bold text-xs sm:text-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              عرض الطلب
            </button>
          </form>
        )}

        {error && <p className="text-xs text-(--coco-danger) mb-4">{error}</p>}

        {loading ? (
          <div className="py-8 text-center text-sm text-(--coco-muted)">جاري تحميل تفاصيل الطلب...</div>
        ) : order ? (
          <div className="space-y-6 text-right">
            {(transferState === 'awaiting' || transferState === 'failed') && (
              <div className="p-5 rounded-2xl bg-(--coco-surface-2) border border-(--coco-accent)/30 space-y-3 text-right">
                <h3 className="text-sm font-bold text-(--coco-text)">{transferState === 'failed' ? 'انتهت مهلة التحويل' : 'الطلب في انتظار التحويل'}</h3>
                <p className="text-xs text-(--coco-muted)">المبلغ المطلوب: {formatEGP(transferAmount)}. صفحة الدفع تعرض الأرقام وتتأكد من التحويل تلقائيًا.</p>
                {safePayUrl(payUrl) ? (
                  <a href={safePayUrl(payUrl)} className="block w-full text-center py-3 rounded-xl bg-(--coco-accent) text-(--coco-accent-ink) text-sm font-extrabold">
                    ادفع الآن
                  </a>
                ) : (
                  <p className="text-xs text-(--coco-muted)">اكتب رقم هاتفك مع رقم الطلب لتظهر صفحة الدفع.</p>
                )}
              </div>
            )}

            {transferState === 'checking' && (
              <div className="p-5 rounded-2xl bg-(--coco-surface-2) border border-(--coco-accent)/30 flex items-center gap-3 text-right">
                <Loader2 className="w-6 h-6 text-(--coco-accent) animate-spin shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-(--coco-text)">جاري مراجعة التحويل</h3>
                  <p className="text-xs text-(--coco-muted) mt-0.5">تأكد أنك حوّلت المبلغ ({formatEGP(transferAmount)}). ستتحدث الحالة هنا تلقائيًا.</p>
                </div>
              </div>
            )}

            {transferState === 'paid' && (
              <div className="p-5 rounded-2xl bg-green-500/10 border border-green-500/30 flex items-center gap-3 text-right">
                <CheckCircle2 className="w-6 h-6 text-green-400 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-(--coco-text)">تم تأكيد الدفع</h3>
                  <p className="text-xs text-(--coco-muted) mt-0.5">وصل تحويلك.</p>
                </div>
              </div>
            )}

            <div className="p-5 rounded-2xl bg-(--coco-surface-2) border border-(--coco-line-soft) space-y-3">
              <h3 className="text-sm font-bold text-(--coco-accent) border-b border-(--coco-line-soft) pb-2 flex items-center gap-2">
                <Truck className="w-4 h-4" />
                <span>حالة الطلب والدفع:</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm text-(--coco-text-2)">
                <div>
                  الحالة: <span className="font-semibold text-(--coco-text)">{order.statusLabel}</span>
                </div>
                <div>
                  تاريخ الطلب: <span className="font-semibold text-(--coco-text)">{showOrderDate(order.date)}</span>
                </div>
                <div>
                  طريقة الدفع: <span className="font-semibold text-(--coco-text)">{order.payment}</span>
                </div>
                <div>
                  الإجمالي النهائي: <span className="font-extrabold text-(--coco-accent)">{formatEGP(order.total)}</span>
                </div>
                {!!order.payOnDelivery && (
                  <div>
                    المتبقي عند الاستلام: <span className="font-semibold text-(--coco-text)">{formatEGP(order.payOnDelivery)}</span>
                  </div>
                )}
                {order.trackingNumber && (
                  <div>
                    رقم الشحنة:{' '}
                    <span className="font-semibold text-(--coco-text)" dir="ltr">
                      {order.trackingNumber}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {order.items.length > 0 && (
              <div className="p-5 rounded-2xl bg-(--coco-surface-2) border border-(--coco-line-soft) space-y-3">
                <h3 className="text-sm font-bold text-(--coco-accent) border-b border-(--coco-line-soft) pb-2 flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4" />
                  <span>المنتجات المطلوبة:</span>
                </h3>
                <div className="space-y-2.5">
                  {order.items.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-(--coco-soft) border border-(--coco-line-soft) text-xs sm:text-sm">
                      <div className="flex items-center gap-3">
                        {item.image && <img src={thumb(item.image)} alt="" loading="lazy" decoding="async" className="w-10 h-12 object-cover rounded-lg bg-(--coco-soft-2)" />}
                        <div>
                          <div className="font-bold text-(--coco-text)">{item.name}</div>
                          {item.variant && <div className="text-[11px] text-(--coco-muted)">الاختيار: {item.variant}</div>}
                        </div>
                      </div>
                      <div className="text-left font-semibold text-(--coco-text-2)">
                        {item.quantity} × {formatEGP(item.unitPrice)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-8 pt-6 border-t border-(--coco-line)">
          <button
            onClick={onNavigateProducts}
            className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-(--coco-accent) hover:bg-(--coco-accent-hover) text-(--coco-accent-ink) font-extrabold text-sm transition-all shadow-xl shadow-(color:--coco-accent)/20 cursor-pointer"
          >
            متابعة التسوق
          </button>
          <button
            onClick={onNavigateHome}
            className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-(--coco-soft) hover:bg-(--coco-soft-2) text-(--coco-text) font-bold text-sm transition-all border border-(--coco-line) cursor-pointer"
          >
            العودة للرئيسية
          </button>
        </div>
      </div>
    </div>
  );
};
