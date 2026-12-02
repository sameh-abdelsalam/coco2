// State and actions of the cart and checkout steps. Every amount comes from the server cart
// (cart.totals); the page only sends the customer's choices.

import { useEffect, useState } from 'react';
import { KokoError } from '../../koko/client';
import { storeConfig } from '../../koko/store-data';
import type { PaymentPlan } from '../../koko/types';
import { checkoutCart, forgetCart, patchCart, removeLine, setLineQuantity, useCart } from '../../services/cartService';
import { rememberOrder } from '../../services/orderService';
import { validateEgyptianPhone } from '../../utils/validation';
import { track, trackPurchase } from '../../koko/tracking';

export type Step = 1 | 2 | 3;

/** Server field keys that belong to the delivery step. */
const DELIVERY_FIELDS = ['name', 'phone', 'altPhone', 'address', 'governorate', 'area'];

export function useCheckout(initialStep: Step, onOrderCompleted?: (orderNumber: string) => void) {
  const cart = useCart();
  const config = storeConfig();
  const payments = config?.payments || [];
  const governorates = config?.shipping.governorates || [];

  const [step, setStep] = useState<Step>(initialStep);
  const [fullName, setFullName] = useState(cart?.customerName || '');
  const [phone, setPhone] = useState(cart?.customerPhone || '');
  const [address, setAddress] = useState('');
  const [governorate, setGovernorateState] = useState(cart?.governorate || '');
  const [area, setAreaState] = useState(cart?.area || '');
  const [payment, setPaymentState] = useState(cart?.payment || payments[0]?.id || 'cod');
  const [plan, setPlanState] = useState<PaymentPlan>((cart?.plan as PaymentPlan) || 'cod');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const paymentMethod = payments.find((p) => p.id === payment);
  const governorateAreas = governorates.find((g) => g.name === governorate)?.areas || [];

  // The deposit / full choice shows only for a transfer method that lets the customer choose, and
  // only once the order reaches the method's minimum (owner, 2026-12-02: each method's own rule).
  const prepay = paymentMethod && !paymentMethod.payOnDelivery ? paymentMethod.prepay : undefined;
  const orderTotal = cart?.totals.total ?? 0;
  const depositEnabled = !!prepay && prepay.mode === 'choice' && orderTotal >= (prepay.depositMinOrder ?? 0);

  /** The plan a method starts the customer on (the server enforces the method's mode again). */
  const planForMethod = (m: typeof paymentMethod, current: PaymentPlan): PaymentPlan => {
    if (!m || m.payOnDelivery) return 'cod';
    const pre = m.prepay;
    if (!pre || pre.mode === 'full') return 'wallet';
    if (pre.mode === 'deposit') return 'deposit';
    if (current === 'wallet' || current === 'deposit') return current;
    return pre.defaultChoice === 'deposit' ? 'deposit' : 'wallet';
  };

  // Keep the cart's payment in step with the page's default choice.
  useEffect(() => {
    if (cart && !cart.payment && payment) {
      patchCart({ payment, plan }).catch(() => undefined);
    }
    // Only when a cart first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart?.id]);

  // Name and phone reach the cart as soon as the phone is valid, so a customer who leaves before
  // pressing any button still shows in the abandoned carts and can get the recovery message.
  useEffect(() => {
    if (!cart || !validateEgyptianPhone(phone).isValid) return;
    if (cart.customerPhone === phone.trim() && cart.customerName === fullName.trim()) return;
    const t = window.setTimeout(() => {
      patchCart({ customerName: fullName.trim(), customerPhone: phone.trim(), step: 'details' }).catch(() => undefined);
    }, 800);
    return () => window.clearTimeout(t);
    // Only the typed details matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, fullName]);

  /** Runs a cart change and turns a failure into the step's error message. */
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setSubmitError(null);
    try {
      await action();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'حدث خطأ غير متوقع، حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const changeQuantity = (index: number, quantity: number) => run(() => setLineQuantity(index, quantity));
  const removeItem = (index: number) => run(() => removeLine(index));

  const setGovernorate = (name: string) => {
    setGovernorateState(name);
    setAreaState('');
    setFieldErrors((e) => ({ ...e, governorate: '' }));
    if (governorates.some((g) => g.name === name)) run(() => patchCart({ governorate: name, area: '', step: 'shipping' }));
  };

  const setArea = (name: string) => {
    setAreaState(name);
    run(() => patchCart({ area: name }));
  };

  const choosePayment = (id: string) => {
    const method = payments.find((p) => p.id === id);
    const nextPlan = planForMethod(method, plan);
    setPaymentState(id);
    setPlanState(nextPlan);
    run(() => patchCart({ payment: id, plan: nextPlan }));
  };

  const choosePlan = (next: PaymentPlan) => {
    setPlanState(next);
    run(() => patchCart({ plan: next }));
  };

  const applyCoupon = (code: string) => run(() => patchCart({ coupon: code.trim() }));
  const removeCoupon = () => run(() => patchCart({ coupon: '' }));

  const goToDelivery = () => {
    if (cart && cart.items.length > 0) {
      setStep(2);
      patchCart({ step: 'details' }).catch(() => undefined);
      track('InitiateCheckout', { cartId: cart.id, value: cart.totals.total, items: cart.items.map((l) => ({ id: l.productId, name: l.name, price: l.unitPrice, quantity: l.quantity })) });
    }
  };

  const validateDelivery = (): boolean => {
    const errors: Record<string, string> = {};
    if (!fullName.trim()) errors.name = 'اكتب الاسم بالكامل.';
    const phoneCheck = validateEgyptianPhone(phone);
    if (!phoneCheck.isValid) errors.phone = phoneCheck.errorMessage || 'رقم الهاتف غير صحيح';
    if (!governorates.some((g) => g.name === governorate)) errors.governorate = 'اختر المحافظة من القائمة.';
    if (governorateAreas.length > 0 && !governorateAreas.some((a) => a.name === area)) errors.area = 'اختر المنطقة من القائمة.';
    if (!address.trim()) errors.address = 'اكتب العنوان بالتفصيل.';
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const goToPayment = () => {
    if (!validateDelivery()) return;
    setStep(3);
    if (cart) track('AddPaymentInfo', { cartId: cart.id, value: cart.totals.total });
    // Name and phone reach the cart, so an unfinished order can be followed up from the dashboard.
    patchCart({ customerName: fullName.trim(), customerPhone: phone.trim(), step: 'payment' }).catch(() => undefined);
  };

  const submitOrder = async () => {
    if (!cart || submitting) return;
    if (!validateDelivery()) {
      setStep(2);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await checkoutCart({
        customerName: fullName.trim(),
        customerPhone: phone.trim(),
        governorate,
        area,
        address: address.trim(),
        payment,
        plan,
      });
      trackPurchase(result.orderNumber, result.total, cart.items.map((l) => ({ id: l.productId, name: l.name, price: l.unitPrice, quantity: l.quantity })));
      rememberOrder({ result, phone: phone.trim(), customerName: fullName.trim(), paymentName: paymentMethod?.name || '' });
      forgetCart();
      onOrderCompleted?.(result.orderNumber);
    } catch (err) {
      if (err instanceof KokoError && Object.keys(err.fields).length > 0) {
        setFieldErrors(err.fields);
        const deliveryError = DELIVERY_FIELDS.find((f) => err.fields[f]);
        if (deliveryError) setStep(2);
        else if (err.fields.products) setStep(1);
        const first = Object.values(err.fields)[0];
        setSubmitError(first || err.message);
      } else {
        setSubmitError(err instanceof Error ? err.message : 'تعذر إرسال الطلب، حاول مرة أخرى.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return {
    cart,
    step,
    setStep,
    form: { fullName, setFullName, phone, setPhone, address, setAddress },
    governorates,
    governorate,
    setGovernorate,
    governorateAreas,
    area,
    setArea,
    payments,
    payment,
    paymentMethod,
    choosePayment,
    depositEnabled,
    plan,
    choosePlan,
    applyCoupon,
    removeCoupon,
    changeQuantity,
    removeItem,
    goToDelivery,
    goToPayment,
    submitOrder,
    fieldErrors,
    submitError,
    clearSubmitError: () => setSubmitError(null),
    busy,
    submitting,
  };
}

export type Checkout = ReturnType<typeof useCheckout>;
