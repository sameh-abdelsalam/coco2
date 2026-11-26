import React, { useState, useEffect, useRef } from 'react';
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  CheckCircle2,
  Truck,
  ShieldCheck,
  CreditCard,
  Smartphone,
  MapPin,
  User,
  Phone,
  ArrowRight,
  ArrowLeft,
  TicketPercent,
  Tag,
  AlertCircle,
  Loader2,
  RefreshCw,
  Lock,
  Clock,
  ChevronDown,
  Check,
} from 'lucide-react';
import {
  submitWebsiteOrderToSystem,
  checkOrderStatusFromBackend,
  updateWalletPaymentDetails,
  checkTransactionIdUsed,
  createPendingPaymentRequest,
  checkPaymentRequestVerified
} from '../services/orderService';
import { getActiveGovernoratesFromSystem, getShippingRateForGovernorate } from '../services/shippingService';
import { validateCouponCode } from '../services/couponService';
import { validateEgyptianPhone } from '../utils/validation';

import { useToast } from '../context/ToastContext';
import { getStoredCartItems, updateCartItemQuantity, removeCartItem, clearCart, CartItem } from '../services/cartService';
import { getLiveStoreSettings, WebsiteStoreSettings } from '../services/settingsService';
import { getSystemProductRaw, getVariantForSelection, isVariantAvailable } from '../services/productService';


const copyToClipboard = (text: string) => {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
};

const fallbackCopy = (text: string) => {
  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    textArea.style.top = '-999999px';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    document.execCommand('copy');
    document.body.removeChild(textArea);
  } catch (err) {
    console.error('Fallback copy error:', err);
  }
};

import { forceScrollToTop } from '../utils/useSmoothScroll';

interface CartPageProps {
  onBack?: () => void;
  onContinueShopping?: () => void;
  onSelectProduct?: (id: string) => void;
  initialItems?: CartItem[];
  onOrderCompleted?: (orderNumber: string) => void;
  initialStep?: 1 | 2 | 3;
}

export const CartPage: React.FC<CartPageProps> = ({
  onBack,
  onContinueShopping,
  onSelectProduct,
  initialItems,
  onOrderCompleted,
  initialStep = 1,
}) => {
  const { showToast } = useToast();
  const handleNavHome = () => {
    if (onContinueShopping) onContinueShopping();
    else if (onBack) onBack();
    else window.location.href = '/';
  };
  // Instant scroll to top on mount
  useEffect(() => {
    forceScrollToTop();
  }, []);

  // Step state: 1 = Cart Items, 2 = Customer Info, 3 = Payment & Confirmation
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(initialStep);

  // Live cart state with persistence
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    if (initialItems && initialItems.length > 0) return initialItems;
    return getStoredCartItems();
  });

  useEffect(() => {
    const handleCartEvent = (e: any) => {
      if (e.detail) {
        setCartItems(e.detail);
      } else {
        setCartItems(getStoredCartItems());
      }
    };
    window.addEventListener('egy_cart_updated', handleCartEvent);
    return () => window.removeEventListener('egy_cart_updated', handleCartEvent);
  }, []);

  // Customer Shipping & Payment Form State
  const [governorateOptions, setGovernorateOptions] = useState(() => getActiveGovernoratesFromSystem());
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState(() => (governorateOptions[0]?.governorateName || 'القاهرة'));
  const [governorateSearch, setGovernorateSearch] = useState(() => (governorateOptions[0]?.governorateName || 'القاهرة'));
  const [isGovernorateOpen, setIsGovernorateOpen] = useState(false);
  const governorateDropdownRef = useRef<HTMLDivElement>(null);

  // Close governorate dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (governorateDropdownRef.current && !governorateDropdownRef.current.contains(e.target as Node)) {
        setIsGovernorateOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredGovernorates = governorateOptions.filter((g) =>
    g.governorateName.toLowerCase().includes(governorateSearch.trim().toLowerCase())
  );

  const handleSelectGovernorate = (govName: string) => {
    setGovernorate(govName);
    setGovernorateSearch(govName);
    setIsGovernorateOpen(false);
  };
  const [address, setAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'wallet'>('cod');
  const [senderPhone, setSenderPhone] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [storeSettings, setStoreSettings] = useState<WebsiteStoreSettings>(() => getLiveStoreSettings());
  const merchantWalletPhone = storeSettings.merchantWalletPhone;
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdOrderNumber, setCreatedOrderNumber] = useState('');
  const [createdOrderId, setCreatedOrderId] = useState('');
  const [livePaymentStatus, setLivePaymentStatus] = useState<'pending' | 'paid' | 'failed'>('pending');

  // 60-Second Wallet Verification State
  const [isVerifyingWallet, setIsVerifyingWallet] = useState(false);
  const [verificationStage, setVerificationStage] = useState<1 | 2 | 3 | 4>(1);
  const [verificationCountdown, setVerificationCountdown] = useState(60);
  const [verificationFailed, setVerificationFailed] = useState(false);
  const [verificationReqId, setVerificationReqId] = useState<string | null>(null);

  // Coupon State
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState('');
  const [couponDiscountAmount, setCouponDiscountAmount] = useState(0);
  const [couponMessage, setCouponMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [submittedGrandTotal, setSubmittedGrandTotal] = useState<number>(0);

  // Price calculations with universal Arabic-Indic & English digit parsing
  const parsePrice = (priceStr?: string | number): number => {
    if (typeof priceStr === 'number') return isNaN(priceStr) ? 0 : priceStr;
    if (!priceStr) return 0;

    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    let str = String(priceStr);
    for (let i = 0; i < 10; i++) {
      str = str.replace(new RegExp(arabicDigits[i], 'g'), String(i));
    }

    const match = str.match(/\d+(?:\.\d+)?/);
    if (match) {
      const parsed = parseFloat(match[0]);
      return isNaN(parsed) ? 0 : parsed;
    }
    return 0;
  };

  const validCartItems = cartItems.filter((item) => item && item.product && item.product.price);

  const itemsSubtotal = validCartItems.reduce(
    (acc, item) => acc + parsePrice(item.product.price) * (item.quantity || 1),
    0
  );

  const shippingInfo = getShippingRateForGovernorate(governorate);
  const shippingCost = shippingInfo.price;
  const carrierName = shippingInfo.carrierName;

  const paymentDiscount = 0;
  const grandTotal = Math.max(0, itemsSubtotal + shippingCost - couponDiscountAmount);

  // Maintain live polling when order is submitted in wallet payment mode
  useEffect(() => {
    if (!isSubmitted || paymentMethod !== 'wallet' || livePaymentStatus === 'paid') {
      return;
    }

    const queryKey = createdOrderId || transactionId || createdOrderNumber;
    if (!queryKey) return;

    const interval = setInterval(async () => {
      const res = await checkOrderStatusFromBackend(queryKey);
      if (res) {
        if (res.paymentStatus === 'paid' || res.status === 'confirmed') {
          setLivePaymentStatus('paid');
        } else if (res.paymentStatus === 'failed' || res.paymentStatus === 'rejected') {
          setLivePaymentStatus('failed');
        }
      }
    }, 2500);

    return () => clearInterval(interval);
  }, [isSubmitted, paymentMethod, createdOrderId, transactionId, createdOrderNumber, livePaymentStatus]);

  const handleApplyCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    setCouponMessage(null);
    const res = validateCouponCode(couponInput, itemsSubtotal);
    if (res.valid) {
      setAppliedCouponCode(res.couponCode);
      setCouponDiscountAmount(res.discountAmount);
      setCouponMessage({ text: res.message, type: 'success' });
    } else {
      setAppliedCouponCode('');
      setCouponDiscountAmount(0);
      setCouponMessage({ text: res.message, type: 'error' });
    }
  };

  const handleRemoveCoupon = () => {
    setCouponInput('');
    setAppliedCouponCode('');
    setCouponDiscountAmount(0);
    setCouponMessage(null);
  };

  const handleUpdateQuantity = (index: number, delta: number) => {
    const res = updateCartItemQuantity(index, delta);
    setCartItems(res.items);
    if (!res.success && res.message) {
      showToast(res.message, 'warning');
    }
  };

  const handleRemoveItem = (index: number) => {
    const updated = removeCartItem(index);
    setCartItems(updated);
  };

  const [submitErrorMessage, setSubmitErrorMessage] = useState<string | null>(null);

  const handleNextToStep2 = () => {
    if (validCartItems.length === 0) return;
    setCurrentStep(2);
    window.scrollTo(0, 0);
  };

  const handleNextToStep3 = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitErrorMessage(null);
    if (!fullName.trim() || !phone.trim() || !address.trim()) {
      setSubmitErrorMessage('برجاء ملء كافة البيانات الإلزامية');
      return;
    }
    const phoneVal = validateEgyptianPhone(phone);
    if (!phoneVal.isValid) {
      setSubmitErrorMessage(phoneVal.errorMessage || 'رقم الهاتف غير صحيح');
      return;
    }
    setCurrentStep(3);
    window.scrollTo(0, 0);
  };

  const handleFinalOrderSubmit = async () => {
    if (validCartItems.length === 0 || isSubmitting || isVerifyingWallet) return;

    // Validate phone number
    const phoneVal = validateEgyptianPhone(phone);
    if (!phoneVal.isValid) {
      setSubmitErrorMessage(phoneVal.errorMessage || 'رقم الهاتف غير صحيح');
      return;
    }

    if (paymentMethod === 'wallet') {
      if (!senderPhone.trim()) {
        setSubmitErrorMessage('برجاء إدخال رقم الهاتف الذي تم التحويل منه');
        return;
      }
      const senderVal = validateEgyptianPhone(senderPhone);
      if (!senderVal.isValid) {
        setSubmitErrorMessage('رقم الهاتف غير صحيح');
        return;
      }
      if (!transactionId.trim()) {
        setSubmitErrorMessage('برجاء إدخال رقم العملية / التحويل');
        return;
      }
    }

    const finalGrandTotal = grandTotal;
    setSubmittedGrandTotal(finalGrandTotal);
    setSubmitErrorMessage(null);

    // If COD Payment -> Issue order immediately to System
    if (paymentMethod === 'cod') {
      setIsSubmitting(true);
      try {
        const result = await submitWebsiteOrderToSystem({
          fullName,
          phone,
          governorate,
          address,
          paymentMethod: 'cod',
          carrierName,
          couponCode: appliedCouponCode || undefined,
          couponDiscountAmount,
          items: validCartItems.map((item) => ({
            productId: item.product.id,
            productTitle: item.product.title,
            selectedSize: item.selectedSize,
            selectedColorName: item.selectedColorName,
            unitPrice: parsePrice(item.product.price),
            quantity: item.quantity,
            thumbnail: item.product.images?.[0] || '',
          })),
          shippingCost,
          paymentDiscount: 0,
          itemsSubtotal,
          grandTotal: finalGrandTotal,
        });

        if (result.success && result.orderNumber && result.orderId) {
          setCreatedOrderNumber(result.orderNumber);
          setCreatedOrderId(result.orderId);
          clearCart();
          setIsSubmitted(true);
          setLivePaymentStatus('paid');
          window.scrollTo(0, 0);
          if (onOrderCompleted) {
            onOrderCompleted(result.orderNumber);
          }
        } else {
          setSubmitErrorMessage('فشل إنشاء الطلب، يرجى المحاولة مرة أخرى');
        }
      } catch (err: any) {
        setSubmitErrorMessage(err?.message || 'تعذر التواصل مع السيرفر، يرجى إعادة المحاولة');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // If Wallet Payment -> Register order immediately, then check instant match or start 60s countdown
    if (paymentMethod === 'wallet') {
      setIsSubmitting(true);
      setIsVerifyingWallet(true);
      setVerificationStage(1);
      setVerificationCountdown(60);
      setVerificationFailed(false);
      window.scrollTo(0, 0);

      try {
        const isUsed = await checkTransactionIdUsed(transactionId.trim());
        if (isUsed) {
          setSubmitErrorMessage('رقم عملية التحويل مستخدم بالفعل في طلب آخر! برجاء إدخال رقم العملية الصحيح');
          setIsSubmitting(false);
          setIsVerifyingWallet(false);
          return;
        }

        // Give user 600ms to see Stage 1 active (Registering Order)
        await new Promise((res) => setTimeout(res, 600));

        // 1. Submit order to system immediately so order is NEVER lost
        const result = await submitWebsiteOrderToSystem({
          fullName,
          phone,
          governorate,
          address,
          paymentMethod: 'wallet',
          senderPhone: senderPhone.trim(),
          transactionId: transactionId.trim(),
          carrierName,
          couponCode: appliedCouponCode || undefined,
          couponDiscountAmount,
          items: validCartItems.map((item) => ({
            productId: item.product.id,
            productTitle: item.product.title,
            selectedSize: item.selectedSize,
            selectedColorName: item.selectedColorName,
            unitPrice: parsePrice(item.product.price),
            quantity: item.quantity,
            thumbnail: item.product.images?.[0] || '',
          })),
          shippingCost,
          paymentDiscount: 0,
          itemsSubtotal,
          grandTotal: finalGrandTotal,
        });

        if (!result.success || !result.orderId || !result.orderNumber) {
          setSubmitErrorMessage(result.errorMessage || 'فشل إنشاء الطلب، يرجى المحاولة مرة أخرى');
          setIsSubmitting(false);
          setIsVerifyingWallet(false);
          return;
        }

        setCreatedOrderNumber(result.orderNumber);
        setCreatedOrderId(result.orderId);

        // Order registered -> Advance to Stage 2 (Checking Money Receipt)
        setVerificationStage(2);

        // 2. Check if SMS already arrived on VPS (SMS arrived BEFORE order creation)
        const isAlreadyVerified = await checkPaymentRequestVerified('', transactionId.trim());
        if (isAlreadyVerified) {
          // Keep Stage 2 visible for at least 800ms so user sees the gateway checking money
          await new Promise((res) => setTimeout(res, 800));

          // Advance to Stage 3 (Finalizing Approval)
          setVerificationStage(3);
          await updateWalletPaymentDetails(
            result.orderId,
            senderPhone.trim(),
            transactionId.trim(),
            finalGrandTotal,
            phone,
            result.orderNumber
          );
          await new Promise((res) => setTimeout(res, 1000));

          // Advance to Stage 4 (Fully Approved)
          setVerificationStage(4);
          await new Promise((res) => setTimeout(res, 600));

          clearCart();
          setIsVerifyingWallet(false);
          setIsSubmitted(true);
          setLivePaymentStatus('paid');
          window.scrollTo(0, 0);
          if (onOrderCompleted) {
            onOrderCompleted(result.orderNumber);
          }
          setIsSubmitting(false);
          return;
        }
      } catch (err: any) {
        setSubmitErrorMessage(err?.message || 'تعذر التواصل مع السيرفر للتحقق من عملية الدفع.');
        setIsVerifyingWallet(false);
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  // Effect for 60-second Wallet Verification Countdown and Live Matching via SSE & fallback check
  useEffect(() => {
    if (!isVerifyingWallet || !createdOrderId) return;

    let secondsLeft = 60;
    let isHandled = false;
    setVerificationCountdown(60);

    const triggerSuccess = async () => {
      if (isHandled) return;
      isHandled = true;
      clearInterval(checkInterval);
      clearInterval(timerInterval);

      // Advance to Stage 3 (Finalizing Approval)
      setVerificationStage(3);
      await updateWalletPaymentDetails(
        createdOrderId,
        senderPhone.trim(),
        transactionId.trim(),
        submittedGrandTotal || grandTotal,
        phone,
        createdOrderNumber
      );
      await new Promise((res) => setTimeout(res, 1000));

      // Advance to Stage 4 (Fully Approved)
      setVerificationStage(4);
      await new Promise((res) => setTimeout(res, 600));

      setIsVerifyingWallet(false);
      clearCart();
      setIsSubmitted(true);
      setLivePaymentStatus('paid');
      window.scrollTo(0, 0);
      if (onOrderCompleted && createdOrderNumber) {
        onOrderCompleted(createdOrderNumber);
      }
    };

    const checkInterval = setInterval(async () => {
      if (isHandled) return;
      const isVerified = await checkPaymentRequestVerified(
        verificationReqId || '',
        transactionId.trim()
      );

      const orderStatus = await checkOrderStatusFromBackend(createdOrderId);
      const isPaidOnBackend = orderStatus?.paymentStatus === 'paid' || orderStatus?.status === 'confirmed';

      if (isVerified || isPaidOnBackend) {
        triggerSuccess();
      }
    }, 2000);

    const timerInterval = setInterval(() => {
      if (isHandled) return;
      secondsLeft -= 1;
      setVerificationCountdown(secondsLeft);
      if (secondsLeft <= 0) {
        isHandled = true;
        clearInterval(timerInterval);
        clearInterval(checkInterval);
        setIsVerifyingWallet(false);
        // Order is saved safely as pending verification
        clearCart();
        setIsSubmitted(true);
        setLivePaymentStatus('pending');
        window.scrollTo(0, 0);
      }
    }, 1000);

    return () => {
      clearInterval(timerInterval);
      clearInterval(checkInterval);
    };
  }, [isVerifyingWallet, createdOrderId, transactionId, createdOrderNumber]);

  return (
    <div dir="rtl" className="relative overflow-hidden w-full min-h-screen pt-32 sm:pt-36 pb-20 px-4 sm:px-6 lg:px-8 w-[min(100%-2rem,1240px)] mx-auto text-white">
      {/* Ambient Transparent Section Watermark behind blur */}
      <div 
        aria-hidden="true" 
        className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[80px] sm:text-[150px] md:text-[200px] lg:text-[250px] font-extrabold tracking-[0.14em] text-white/[0.022] uppercase"
      >
        SHOPPING CART
      </div>
      
      {/* Top Header */}
      <div className="text-center mb-8 pb-6 border-b border-white/[0.08]">
        <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight flex items-center justify-center gap-3">
          <ShoppingBag className="w-7 h-7 sm:w-9 sm:h-9 text-[#d8f946]" />
          <span>سلة المشتريات والطلب السريع</span>
        </h1>
        <p className="text-xs sm:text-sm text-neutral-400 mt-1">
          إتمام الطلب في خطوات سريعة ومنظمة
        </p>

        {/* Step-by-Step Progress Indicator Bar with Icons */}
        {!isSubmitted && cartItems.length > 0 && (
          <div className="flex items-center justify-center gap-2 sm:gap-4 mt-6 max-w-md mx-auto">
            
            {/* Step 1 Pill */}
            <button
              onClick={() => setCurrentStep(1)}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all border inline-flex items-center justify-center gap-1.5 ${
                currentStep === 1
                  ? 'bg-[#d8f946] text-black border-[#d8f946] shadow-md shadow-[#d8f946]/20'
                  : currentStep > 1
                  ? 'bg-[#d8f946]/10 text-[#d8f946] border-[#d8f946]/30'
                  : 'bg-white/5 text-neutral-400 border-white/10'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
              <span>منتجات السلة</span>
            </button>

            <ArrowLeft className="w-3.5 h-3.5 text-neutral-600 shrink-0" />

            {/* Step 2 Pill */}
            <button
              onClick={() => {
                if (cartItems.length > 0) setCurrentStep(2);
              }}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all border inline-flex items-center justify-center gap-1.5 ${
                currentStep === 2
                  ? 'bg-[#d8f946] text-black border-[#d8f946] shadow-md shadow-[#d8f946]/20'
                  : currentStep > 2
                  ? 'bg-[#d8f946]/10 text-[#d8f946] border-[#d8f946]/30'
                  : 'bg-white/5 text-neutral-400 border-white/10'
              }`}
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>بيانات التوصيل</span>
            </button>

            <ArrowLeft className="w-3.5 h-3.5 text-neutral-600 shrink-0" />

            {/* Step 3 Pill */}
            <button
              onClick={() => {
                if (fullName && phone && address) setCurrentStep(3);
              }}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all border inline-flex items-center justify-center gap-1.5 ${
                currentStep === 3
                  ? 'bg-[#d8f946] text-black border-[#d8f946] shadow-md shadow-[#d8f946]/20'
                  : 'bg-white/5 text-neutral-400 border-white/10'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5 shrink-0" />
              <span>طريقة الدفع</span>
            </button>

          </div>
        )}
      </div>

      {/* COD Submission Loading Screen */}
      {isSubmitting && paymentMethod === 'cod' ? (
        <div className="max-w-md mx-auto p-8 rounded-3xl bg-[#171719] border border-[#d8f946]/30 shadow-2xl text-center flex flex-col items-center gap-4 my-8">
          <Loader2 className="w-12 h-12 text-[#d8f946] animate-spin" />
          <h2 className="text-lg font-extrabold text-white">جاري إرسال وتأكيد الطلب...</h2>
          <p className="text-xs text-neutral-400">يرجى الانتظار لحظات لتسجيل طلبك وحجز المنتجات</p>
        </div>
      ) : (isSubmitting && paymentMethod === 'wallet') || isVerifyingWallet ? (
        /* Rich Animated Wallet Verification & Money Receipt Loading Screen */
        <div className="max-w-xl mx-auto p-6 sm:p-8 rounded-3xl bg-[#171719] border border-[#d8f946]/40 shadow-2xl text-center flex flex-col items-center gap-6 my-8 relative overflow-hidden">
          
          {/* Subtle Glowing Background Effect */}
          <div className="absolute -top-24 -left-24 w-48 h-48 bg-[#d8f946]/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-[#d8f946]/10 rounded-full blur-3xl pointer-events-none" />

          {/* Top Live Verification Status Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#d8f946]/10 border border-[#d8f946]/30 text-[#d8f946] text-xs font-bold">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full rounded-full bg-[#d8f946] opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#d8f946]"></span>
            </span>
            <span>جاري التحقق اللحظي من وصول المبلغ إلى المحفظة</span>
          </div>

          {/* Central Shield Icon with Dynamic Pulse Spinner */}
          <div className="relative w-28 h-28 flex items-center justify-center my-1">
            <div className="absolute inset-0 rounded-full border-4 border-[#d8f946]/20 animate-spin border-t-[#d8f946]" />
            <div className="absolute inset-2 rounded-full border-2 border-dashed border-[#d8f946]/40 animate-[spin_10s_linear_infinite]" />
            <div className="w-18 h-18 rounded-full bg-[#121214] border border-[#d8f946]/40 flex items-center justify-center shadow-2xl">
              <ShieldCheck className="w-9 h-9 text-[#d8f946]" />
            </div>
          </div>

          {/* Heading and Live Countdown */}
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-white">التحقق من إشعار التحويل البنكي</h2>
            <p className="text-xs sm:text-sm text-neutral-400 mt-1.5 max-w-md mx-auto">
              يقوم النظام الآن بمطابقة رقم العملية والمبلغ المستلم فورياً تلقائياً عبر تطبيق التوثيق
            </p>
          </div>

          {/* Live Multi-Stage Verification Timeline */}
          <div className="w-full bg-[#121214] border border-white/10 rounded-2xl p-4 text-xs text-right space-y-3">
            {/* Stage 1: Order Registered */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                  verificationStage >= 1 ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-neutral-800 text-neutral-500'
                }`}>
                  {verificationStage > 1 ? <Check className="w-3.5 h-3.5" /> : '1'}
                </div>
                <span className={verificationStage >= 1 ? 'text-white font-medium' : 'text-neutral-500'}>
                  تسجيل بيانات الطلب ورقم الفاتورة {createdOrderNumber ? `(#${createdOrderNumber})` : ''}
                </span>
              </div>
              <span className="text-[10px] text-emerald-400 font-semibold">مكتمل</span>
            </div>

            {/* Stage 2: Verification of Money Receipt */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                  verificationStage === 2 ? 'bg-[#d8f946]/20 text-[#d8f946] border border-[#d8f946]/40' :
                  verificationStage > 2 ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-neutral-800 text-neutral-500'
                }`}>
                  {verificationStage > 2 ? <Check className="w-3.5 h-3.5" /> : verificationStage === 2 ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '2'}
                </div>
                <span className={verificationStage >= 2 ? 'text-white font-medium' : 'text-neutral-500'}>
                  فحص إشعار التحويل البنكي والتأكد من إيداع المال
                </span>
              </div>
              <span className="text-[10px] text-[#d8f946] font-semibold">
                {verificationStage === 2 ? `جاري الفحص (${verificationCountdown}ث)` : verificationStage > 2 ? 'تم التأكيد' : 'قيد الانتظار'}
              </span>
            </div>

            {/* Stage 3: Approval & Order Confirmation */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                  verificationStage >= 3 ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-neutral-800 text-neutral-500'
                }`}>
                  {verificationStage >= 3 ? <Check className="w-3.5 h-3.5" /> : '3'}
                </div>
                <span className={verificationStage >= 3 ? 'text-white font-medium' : 'text-neutral-500'}>
                  اعتماد الدفع وتحويل الطلب للتجهيز
                </span>
              </div>
              <span className="text-[10px] text-neutral-500">
                {verificationStage >= 3 ? 'مكتمل' : 'معلق'}
              </span>
            </div>
          </div>

          {/* Key Transaction Summary Card */}
          <div className="w-full p-4 rounded-2xl bg-[#121214] border border-white/5 space-y-2 text-xs text-neutral-300 text-right">
            <div className="flex justify-between items-center pb-2 border-b border-white/5">
              <span className="text-neutral-400">إجمالي المبلغ المطلوب:</span>
              <strong className="text-[#d8f946] font-bold text-sm">{(submittedGrandTotal || grandTotal).toLocaleString()} ج.م</strong>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-neutral-400">رقم العملية (المرجعي):</span>
              <strong className="text-white font-mono tracking-wider">{transactionId}</strong>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-neutral-400">رقم المحفظة المحول منها:</span>
              <strong className="text-white font-mono">{senderPhone}</strong>
            </div>
          </div>

        </div>
      ) : verificationFailed ? (
        <div className="max-w-xl mx-auto p-8 sm:p-10 rounded-3xl bg-[#171719] border border-red-500/40 shadow-2xl text-center flex flex-col items-center gap-6">
          <div className="w-16 h-16 rounded-full bg-red-500/20 border-2 border-red-500 text-red-400 flex items-center justify-center shadow-lg">
            <AlertCircle className="w-8 h-8" />
          </div>

          <div>
            <span className="text-red-400 text-xs font-bold tracking-wider uppercase block mb-1">
              عفواً، فشل التوثيق التلقائي للدفع
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white">
              لم يتلقَّ النظام تأكيد التحويل إلكترونياً
            </h2>
            <p className="text-neutral-300 text-xs sm:text-sm mt-2 leading-relaxed">
              لم نتمكن من التحقق من العملية خلال مهلة الـ 60 ثانية. إذا كنت قد قمت بالتحويل بالفعل، يرجى التواصل مع الإدارة لمراجعة طلبك وإتمامه.
            </p>
          </div>

          <div className="w-full p-4 rounded-2xl bg-[#121214] border border-red-500/20 text-right space-y-2 text-xs text-neutral-300">
            <div className="flex justify-between">
              <span>رقم عملية التحويل المدخل:</span>
              <strong className="text-white font-mono">{transactionId}</strong>
            </div>
            <div className="flex justify-between">
              <span>رقم الهاتف المحول منه:</span>
              <strong className="text-white">{senderPhone}</strong>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 w-full mt-2">
            <button
              onClick={handleNavHome}
              className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-white font-bold text-xs sm:text-sm border border-white/10 transition-all cursor-pointer"
            >
              العودة للرئيسية
            </button>
            <button
              onClick={() => {
                setVerificationFailed(false);
                setIsVerifyingWallet(true);
              }}
              className="flex-1 py-3 rounded-xl bg-[#d8f946] hover:bg-[#c2e438] text-black font-extrabold text-xs sm:text-sm transition-all shadow-md cursor-pointer"
            >
              إعادة محاولة التوثيق
            </button>
          </div>
        </div>
      ) : isSubmitted ? (
        <div className="max-w-xl mx-auto p-8 sm:p-10 rounded-3xl bg-[#171719] border border-[#d8f946]/40 shadow-2xl text-center flex flex-col items-center gap-6">
          
          {paymentMethod === 'cod' ? (
            <>
              <div className="w-16 h-16 rounded-full bg-[#d8f946]/20 border-2 border-[#d8f946] text-[#d8f946] flex items-center justify-center shadow-lg shadow-[#d8f946]/20">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div>
                <span className="text-[#d8f946] text-xs font-bold tracking-wider uppercase block mb-1">
                  تم استلام طلبك بنجاح
                </span>
                <h2 className="text-2xl font-extrabold text-white">
                  شكراً لك، {fullName || 'عميلنا العزيز'}
                </h2>
                <p className="text-neutral-300 text-xs sm:text-sm mt-2 leading-relaxed">
                  رقم الطلب الخاص بك: <strong className="text-[#d8f946] font-mono">{createdOrderNumber}</strong>
                </p>
              </div>

              <div className="w-full p-4 rounded-2xl bg-[#121214] border border-white/5 text-right space-y-2 text-xs sm:text-sm text-neutral-300">
                <div className="flex justify-between">
                  <span>العنوان:</span>
                  <strong className="text-white">{address} - {governorate}</strong>
                </div>
                <div className="flex justify-between">
                  <span>طريقة الدفع:</span>
                  <strong className="text-[#d8f946]">الدفع كاش عند الاستلام</strong>
                </div>
                <div className="flex justify-between pt-2 border-t border-white/10 text-sm sm:text-base font-bold text-white">
                  <span>الإجمالي النهائي:</span>
                  <span className="text-[#d8f946]">{(submittedGrandTotal || grandTotal).toLocaleString()} ج.م</span>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* PAID State: Verified Successfully */}
              {livePaymentStatus === 'paid' && (
                <div className="w-full space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/20 border-2 border-emerald-400 text-emerald-400 flex items-center justify-center">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>

                  <div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                      تم استلام المبلغ وتأكيد الطلب بنجاح
                    </h2>
                    <p className="text-neutral-400 text-xs sm:text-sm mt-1">
                      شكراً لك، <strong className="text-white">{fullName}</strong> • رقم الطلب: <strong className="text-[#d8f946] font-mono">{createdOrderNumber}</strong>
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#121214] border border-white/10 text-right space-y-2 text-xs text-neutral-300">
                    <div className="flex justify-between items-center">
                      <span className="text-neutral-400">حالة الدفع:</span>
                      <strong className="text-emerald-400 font-bold">مؤكد ومكتمل إلكترونياً</strong>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-neutral-400">رقم عملية التحويل:</span>
                      <strong className="text-white font-mono">{transactionId}</strong>
                    </div>
                    <div className="flex justify-between items-center pt-2 border-t border-white/10 text-sm font-bold">
                      <span className="text-neutral-300">المبلغ المدفوع:</span>
                      <span className="text-[#d8f946]">{(submittedGrandTotal || grandTotal).toLocaleString()} ج.م</span>
                    </div>
                  </div>
                </div>
              )}

              {/* PENDING State: Order Saved Safely, but Auto Verification Timed Out */}
              {livePaymentStatus === 'pending' && (
                <div className="w-full space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-amber-500/20 border-2 border-amber-400 text-amber-400 flex items-center justify-center">
                    <AlertCircle className="w-8 h-8" />
                  </div>

                  <div>
                    <h2 className="text-lg sm:text-xl font-extrabold text-white">
                      تم تسجيل طلبك بنجاح، ولكن تعذر التوثيق التلقائي للدفع
                    </h2>
                    <p className="text-neutral-300 text-xs sm:text-sm mt-2 leading-relaxed">
                      تم حفظ طلبك رقم (<strong className="text-[#d8f946] font-mono">{createdOrderNumber}</strong>) بنجاح في النظام. ولكن تعثرت المطابقة التلقائية، يرجى التواصل مع الإدارة لمراجعة وإقرار عملية التحويل رقم (<strong className="text-white font-mono">{transactionId}</strong>).
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#121214] border border-amber-500/20 text-right space-y-2 text-xs text-neutral-300">
                    <div className="flex justify-between items-center">
                      <span className="text-neutral-400">حالة الطلب:</span>
                      <strong className="text-amber-400 font-bold">مسجل وبانتظار مراجعة الإدارة</strong>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-neutral-400">رقم عملية التحويل:</span>
                      <strong className="text-white font-mono">{transactionId}</strong>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-neutral-400">رقم المحول منه:</span>
                      <strong className="text-white font-mono">{senderPhone}</strong>
                    </div>
                    <div className="flex justify-between items-center pt-2 border-t border-white/10 text-sm font-bold">
                      <span className="text-neutral-300">المبلغ المطلوب:</span>
                      <span className="text-[#d8f946]">{(submittedGrandTotal || grandTotal).toLocaleString()} ج.م</span>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      const msg = encodeURIComponent(`مرحباً، أود التواصل بشأن طلبي رقم ${createdOrderNumber}، رقم عملية التحويل ${transactionId}`);
                      window.open(`https://wa.me/2${merchantWalletPhone}?text=${msg}`, '_blank');
                    }}
                    className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-black font-extrabold text-xs sm:text-sm transition-all cursor-pointer shadow-lg flex items-center justify-center gap-2"
                  >
                    <span>التواصل مع الإدارة لتأكيد التحويل فوراً</span>
                  </button>
                </div>
              )}

              {livePaymentStatus === 'failed' && (
                <div className="w-full space-y-5">
                  <div className="w-16 h-16 mx-auto rounded-full bg-red-500/20 border-2 border-red-400 text-red-400 flex items-center justify-center">
                    <AlertCircle className="w-8 h-8" />
                  </div>

                  <div>
                    <span className="text-red-400 text-xs font-bold tracking-wider uppercase block mb-1">
                      تعذر التأكيد أو رفض الدفع
                    </span>
                    <h2 className="text-xl font-extrabold text-white">
                      لم يتم التحقق من العملية
                    </h2>
                    <p className="text-neutral-300 text-xs sm:text-sm mt-2 leading-relaxed">
                      يرجى التأكد من رقم التحويل وتفاصيل العملية أو إعادة إرسال بيانات الدفع.
                    </p>
                  </div>

                  <button
                    onClick={() => {
                      setIsSubmitted(false);
                      setCurrentStep(3);
                    }}
                    className="px-6 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold text-xs cursor-pointer"
                  >
                    إعادة محاولة الدفع
                  </button>
                </div>
              )}
            </>
          )}

          {onOrderCompleted && createdOrderNumber && (
            <button
              onClick={() => onOrderCompleted(createdOrderNumber)}
              className="w-full py-3.5 rounded-xl bg-[#d8f946] hover:bg-[#c2e438] text-black font-extrabold text-xs sm:text-sm transition-all shadow-lg cursor-pointer mt-3"
            >
              عرض الفاتورة وتفاصيل الطلب الكاملة
            </button>
          )}

          <button
            onClick={handleNavHome}
            className="w-full py-3 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white font-bold text-xs sm:text-sm border border-white/10 transition-all cursor-pointer mt-2"
          >
            متابعة التسوق والعودة للرئيسية
          </button>
        </div>
      ) : cartItems.length === 0 ? (
        /* Empty Cart State */
        <div className="py-16 text-center flex flex-col items-center gap-4 bg-[#171719] rounded-3xl border border-white/10 p-8">
          <ShoppingBag className="w-14 h-14 text-neutral-600" />
          <h2 className="text-xl font-bold text-white">سلة المشتريات فارغة</h2>
          <p className="text-neutral-400 text-xs sm:text-sm">أضف بعض القطع المميزة إلى السلة للبدء في طلبك</p>
          <button
            onClick={handleNavHome}
            className="px-6 py-2.5 rounded-full bg-[#d8f946] text-black font-bold text-xs sm:text-sm hover:bg-[#c2e438] transition-colors cursor-pointer"
          >
            استعرض التشكيلات
          </button>
        </div>
      ) : (
        /* Step-by-step Content Views without outer container on mobile */
        <div className="bg-transparent sm:bg-[#171719] rounded-none sm:rounded-3xl border-0 sm:border sm:border-white/[0.08] p-0 sm:p-8 shadow-none sm:shadow-xl">
          
          {/* STEP 1: CART ITEMS REVIEW */}
          {currentStep === 1 && (
            <div className="flex flex-col gap-5">
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <h2 className="text-base sm:text-lg font-bold text-white">
                  مراجعة القطع والكميات ({validCartItems.length})
                </h2>
                <span className="text-xs text-neutral-400">تحقق من المقاسات والكميات</span>
              </div>

              {/* Clean List Layout for Mobile & Desktop */}
              <div className="flex flex-col divide-y divide-white/10 sm:divide-y-0 sm:gap-3.5">
                {validCartItems.map((item, idx) => (
                  <div
                    key={`${item.product.id}-${idx}`}
                    className="py-3.5 sm:p-3.5 sm:rounded-2xl bg-transparent sm:bg-[#121214] border-0 sm:border sm:border-white/5 flex flex-row items-center gap-3 sm:gap-4"
                  >
                    {/* Thumbnail */}
                    <div
                      onClick={() => onSelectProduct(item.product.id)}
                      className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-xl overflow-hidden bg-[#18181a] border border-white/10 cursor-pointer"
                    >
                      <img
                        src={item.product.images[0]}
                        alt={item.product.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>

                    {/* Content Details */}
                    <div className="flex-1 min-w-0 flex flex-col gap-0.5 text-right">
                      <span className="text-[10px] text-[#d8f946] font-semibold">
                        {item.product.category}
                      </span>
                      <h3
                        onClick={() => onSelectProduct(item.product.id)}
                        className="text-xs sm:text-sm font-bold text-white truncate cursor-pointer hover:text-[#d8f946] transition-colors"
                      >
                        {item.product.title}
                      </h3>

                      <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                        <span>المقاس: <strong className="text-white">{item.selectedSize}</strong></span>
                        <span>•</span>
                        <span>اللون: <strong className="text-white">{item.selectedColorName}</strong></span>
                      </div>

                      <span className="text-xs sm:text-sm font-extrabold text-[#d8f946] mt-0.5">
                        {item.product.price}
                      </span>
                    </div>

                    {/* Actions: Quantity & Trash */}
                    <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2 shrink-0">
                      <div className="flex items-center gap-1.5 sm:gap-2 border border-white/10 bg-[#171719] rounded-lg px-1.5 py-0.5 sm:px-2 sm:py-1">
                        <button
                          onClick={() => handleUpdateQuantity(idx, -1)}
                          className="w-5 h-5 sm:w-6 sm:h-6 rounded bg-white/5 hover:bg-white/10 text-white flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-bold text-white px-1">
                          {item.quantity}
                        </span>
                        <button
                          onClick={() => handleUpdateQuantity(idx, 1)}
                          className="w-5 h-5 sm:w-6 sm:h-6 rounded bg-white/5 hover:bg-white/10 text-white flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <button
                        onClick={() => handleRemoveItem(idx)}
                        title="حذف القطعة"
                        className="text-neutral-400 hover:text-red-400 p-1 sm:p-1.5 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Subtotal Preview & Action */}
              <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="text-center sm:text-right">
                  <span className="text-xs text-neutral-400 block">إجمالي سعر القطع:</span>
                  <span className="text-xl font-extrabold text-[#d8f946]">{itemsSubtotal.toLocaleString()} ج.م</span>
                </div>

                <button
                  onClick={handleNextToStep2}
                  className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-[#d8f946] hover:bg-[#c2e438] text-black font-extrabold text-xs sm:text-sm transition-all shadow-lg cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>متابعة إلى بيانات التوصيل</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: CUSTOMER & DELIVERY INFO */}
          {currentStep === 2 && (
            <form onSubmit={handleNextToStep3} className="flex flex-col gap-5">
              <div className="flex items-center justify-between pb-3 border-b border-white/5">
                <h2 className="text-base sm:text-lg font-bold text-white">
                  بيانات التوصيل والشحن
                </h2>
                <span className="text-xs text-neutral-400">حقول التوصيل المطلوبة</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-neutral-300 block mb-1.5">
                    الاسم بالكامل <span className="text-red-400">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="اسمك الثلاثي"
                      className="w-full pr-10 pl-3 py-2.5 rounded-xl bg-[#121214] border border-white/10 text-white text-xs sm:text-sm placeholder:text-neutral-500 focus:outline-none focus:border-[#d8f946]"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-neutral-300 block mb-1.5">
                    رقم الهاتف (الواتساب لتأكيد الشحن) <span className="text-red-400">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="01xxxxxxxxx"
                      className="w-full pr-10 pl-3 py-2.5 rounded-xl bg-[#121214] border border-white/10 text-white text-xs sm:text-sm placeholder:text-neutral-500 focus:outline-none focus:border-[#d8f946]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-neutral-300 block mb-1.5">
                    المحافظة <span className="text-red-400">*</span>
                  </label>
                  <div className="relative" ref={governorateDropdownRef}>
                    <MapPin className="w-4 h-4 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2 z-10 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={governorateSearch}
                      onFocus={() => setIsGovernorateOpen(true)}
                      onChange={(e) => {
                        setGovernorateSearch(e.target.value);
                        setGovernorate(e.target.value);
                        setIsGovernorateOpen(true);
                      }}
                      placeholder="اكتب اسم المحافظة..."
                      className="w-full pr-10 pl-9 py-2.5 rounded-xl bg-[#121214] border border-white/10 text-white text-xs sm:text-sm placeholder:text-neutral-500 focus:outline-none focus:border-[#d8f946]"
                    />
                    <ChevronDown
                      className={`w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 cursor-pointer transition-transform ${isGovernorateOpen ? 'rotate-180' : ''}`}
                      onClick={() => setIsGovernorateOpen(!isGovernorateOpen)}
                    />

                    {/* Searchable System Options List */}
                    {isGovernorateOpen && (
                      <div className="absolute z-50 top-full right-0 left-0 mt-1.5 max-h-56 overflow-y-auto bg-[#171719] border border-white/15 rounded-xl shadow-2xl divide-y divide-white/5 text-xs">
                        {filteredGovernorates.length > 0 ? (
                          filteredGovernorates.map((g) => (
                            <div
                              key={g.governorateName}
                              onClick={() => handleSelectGovernorate(g.governorateName)}
                              className={`p-3 cursor-pointer flex items-center justify-between hover:bg-[#d8f946]/10 hover:text-[#d8f946] transition-colors ${
                                governorate === g.governorateName ? 'bg-[#d8f946]/15 text-[#d8f946] font-bold' : 'text-neutral-200'
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <span>{g.governorateName}</span>
                                {g.carrierName && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-neutral-400">
                                    {g.carrierName}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[11px] font-semibold text-[#d8f946]">
                                  {g.price === 0 ? 'الشحن مجاني' : `${g.price} ج.م`}
                                </span>
                                {governorate === g.governorateName && <Check className="w-3.5 h-3.5 text-[#d8f946]" />}
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="p-3 text-neutral-400 text-center text-xs">
                            لا توجد محافظة بهذا الاسم في قائمة الشحن المسجلة
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-neutral-300 block mb-1.5">
                    العنوان بالتفصيل (المنطقة، الشارع، رقم المبنى) <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="مثال: مدينة نصر - شارع الطيران - عمارة 15"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#121214] border border-white/10 text-white text-xs sm:text-sm placeholder:text-neutral-500 focus:outline-none focus:border-[#d8f946]"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setCurrentStep(1)}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-300 text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>الرجوع لمراجعة السلة</span>
                </button>

                <button
                  type="submit"
                  className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-[#d8f946] hover:bg-[#c2e438] text-black font-extrabold text-xs sm:text-sm transition-all shadow-lg cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>متابعة إلى طريقة الدفع</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: PAYMENT METHOD & FINAL ORDER CONFIRMATION */}
          {currentStep === 3 && (
            <div className="flex flex-col gap-5">
              <div className="flex items-center justify-between pb-3 border-b border-white/5">
                <h2 className="text-base sm:text-lg font-bold text-white">
                  طريقة الدفع وتأكيد الطلب
                </h2>
                <span className="text-xs text-neutral-400">اختر طريقة الدفع وتطبيق الكوبون</span>
              </div>

              {/* Coupon Code Section */}
              <div className="p-4 rounded-2xl bg-[#121214] border border-white/10 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#d8f946]">
                  <TicketPercent className="w-4 h-4" />
                  <span>هل لديك كود خصم أو كوبون شراكة؟</span>
                </div>

                {appliedCouponCode ? (
                  <div className="flex items-center justify-between p-3 rounded-xl bg-[#d8f946]/10 border border-[#d8f946]/30 text-xs">
                    <div className="flex items-center gap-2 text-white">
                      <Tag className="w-4 h-4 text-[#d8f946]" />
                      <span>كود الخصم المطبق: <strong className="text-[#d8f946] font-bold">{appliedCouponCode}</strong> (-{couponDiscountAmount.toLocaleString()} ج.م)</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="text-red-400 hover:text-red-300 underline font-semibold cursor-pointer"
                    >
                      إزالة الكود
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleApplyCoupon} className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      placeholder="أدخل كود الخصم (مثال: WELCOME10)"
                      className="flex-1 px-3 py-2 rounded-xl bg-[#171719] border border-white/10 text-white text-xs uppercase placeholder:normal-case placeholder:text-neutral-500 focus:outline-none focus:border-[#d8f946]"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#d8f946] hover:bg-[#c2e438] text-black font-bold text-xs transition-colors shrink-0 cursor-pointer"
                    >
                      تطبيق الكود
                    </button>
                  </form>
                )}

                {couponMessage && (
                  <div className={`p-2.5 rounded-xl text-xs flex items-center gap-2 ${
                    couponMessage.type === 'success' ? 'bg-green-500/10 text-green-400 border border-green-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'
                  }`}>
                    {couponMessage.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                    <span>{couponMessage.text}</span>
                  </div>
                )}
              </div>

              {/* Strict Payment Methods Options */}
              <div className="grid grid-cols-1 gap-3">
                
                {/* 1. Cash on Delivery */}
                <button
                  type="button"
                  onClick={() => setPaymentMethod('cod')}
                  className={`p-4 rounded-2xl border text-right transition-all flex items-center justify-between cursor-pointer ${
                    paymentMethod === 'cod'
                      ? 'bg-[#d8f946]/10 border-[#d8f946] text-white shadow-md'
                      : 'bg-[#121214] border-white/10 text-neutral-300 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#d8f946]/20 text-[#d8f946] flex items-center justify-center shrink-0">
                      <Truck className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-xs sm:text-sm font-bold text-white">الدفع عند الاستلام</h4>
                      <span className="text-[11px] text-neutral-400">إمكانية فتح ومعاينة الشحنة قبل الدفع للمندوب</span>
                    </div>
                  </div>
                  {paymentMethod === 'cod' && <CheckCircle2 className="w-5 h-5 text-[#d8f946]" />}
                </button>

                {/* 2. Electronic Wallet Payment Gateway */}
                <button
                  type="button"
                  onClick={() => setPaymentMethod('wallet')}
                  className={`p-4 rounded-2xl border text-right transition-all flex items-center justify-between cursor-pointer ${
                    paymentMethod === 'wallet'
                      ? 'bg-[#d8f946]/10 border-[#d8f946] text-white shadow-md'
                      : 'bg-[#121214] border-white/10 text-neutral-300 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#d8f946]/20 text-[#d8f946] flex items-center justify-center shrink-0">
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                        <span>الدفع عن طريق المحفظة الإلكترونية ({storeSettings.merchantWalletName || 'فودافون كاش'})</span>
                      </h4>
                      <span className="text-[11px] text-neutral-400">تحويل مباشر على محفظة ({storeSettings.merchantWalletName || 'فودافون كاش'})</span>
                    </div>
                  </div>
                  {paymentMethod === 'wallet' && <CheckCircle2 className="w-5 h-5 text-[#d8f946]" />}
                </button>

              </div>

              {/* Electronic Wallet Gateway Payment Panel */}
              {paymentMethod === 'wallet' && (
                <div className="p-5 rounded-2xl bg-[#121214] border border-[#d8f946]/30 space-y-4">
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#d8f946]/10 border border-[#d8f946]/20">
                    <div>
                      <span className="text-[11px] text-neutral-400 block">رقم محفظة ({storeSettings.merchantWalletName || 'فودافون كاش'}) للتحويل إليها:</span>
                      <strong className="text-base font-mono text-[#d8f946] tracking-wider">{merchantWalletPhone}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        copyToClipboard(merchantWalletPhone);
                        alert('تم نسخ رقم المحفظة بنجاح');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#d8f946] text-black font-bold text-xs cursor-pointer hover:bg-[#c2e438]"
                    >
                      نسخ الرقم
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-semibold text-neutral-300 block mb-1">
                        رقم الهاتف الذي تم التحويل منه <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="tel"
                        required
                        value={senderPhone}
                        onChange={(e) => setSenderPhone(e.target.value)}
                        placeholder="01xxxxxxxxx"
                        className="w-full px-3 py-2.5 rounded-xl bg-[#171719] border border-white/10 text-white text-xs sm:text-sm focus:outline-none focus:border-[#d8f946]"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-neutral-300 block mb-1">
                        مبلغ التحويل (تلقائي من قيمة الطلب)
                      </label>
                      <input
                        type="text"
                        disabled
                        value={`${grandTotal.toLocaleString()} ج.م`}
                        className="w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-[#d8f946] font-bold text-xs sm:text-sm cursor-not-allowed opacity-80"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-neutral-300 block mb-1">
                      رقم العملية / الرقم المرجعي للتحويل <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={transactionId}
                      onChange={(e) => setTransactionId(e.target.value)}
                      placeholder="أدخل رقم العملية أو الرقم المرجعي المذكور في رسالة التحويل"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#171719] border border-white/10 text-white text-xs sm:text-sm focus:outline-none focus:border-[#d8f946] font-mono"
                    />
                  </div>
                </div>
              )}

              {/* Order Final Cost Summary Box */}
              <div className="p-4 rounded-2xl bg-[#121214] border border-white/5 space-y-2 text-xs sm:text-sm text-neutral-300">
                <div className="flex justify-between">
                  <span>الاسم والموبايل:</span>
                  <strong className="text-white">{fullName} ({phone})</strong>
                </div>
                <div className="flex justify-between">
                  <span>إجمالي سعر القطع:</span>
                  <span className="font-bold text-white">{itemsSubtotal.toLocaleString()} ج.م</span>
                </div>
                <div className="flex justify-between">
                  <span>مصاريف الشحن ({governorate} - {carrierName}):</span>
                  <span className="font-bold text-white">{shippingCost} ج.م</span>
                </div>
                {couponDiscountAmount > 0 && (
                  <div className="flex justify-between text-[#d8f946]">
                    <span>خصم كوبون الخصم ({appliedCouponCode}):</span>
                    <span className="font-bold">-{couponDiscountAmount.toLocaleString()} ج.م</span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-white/10 text-base sm:text-lg font-extrabold text-white">
                  <span>الإجمالي النهائي المستحق:</span>
                  <span className="text-[#d8f946]">{grandTotal.toLocaleString()} ج.م</span>
                </div>
              </div>

              {/* Error Banner if submit failed */}
              {submitErrorMessage && (
                <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <AlertCircle className="w-5 h-5 shrink-0 text-red-400" />
                    <span>{submitErrorMessage}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSubmitErrorMessage(null)}
                    className="px-2.5 py-1 rounded-lg bg-white/10 text-white text-xs font-semibold hover:bg-white/20"
                  >
                    تجاهل
                  </button>
                </div>
              )}

              {/* Action Buttons */}
              <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setCurrentStep(2)}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-300 text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>الرجوع لتعديل بيانات التوصيل</span>
                </button>

                <button
                  type="button"
                  onClick={handleFinalOrderSubmit}
                  disabled={isSubmitting}
                  className="w-full sm:w-auto px-9 py-4 rounded-xl bg-[#d8f946] hover:bg-[#c2e438] text-black font-extrabold text-sm sm:text-base shadow-xl shadow-[#d8f946]/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting
                    ? 'جاري إرسال البيانات...'
                    : paymentMethod === 'wallet'
                    ? 'إرسال بيانات التحويل وتأكيد الطلب'
                    : 'تأكيد وإتمام الطلب الآن'}
                </button>
              </div>

            </div>
          )}

        </div>
      )}

    </div>
  );
};
