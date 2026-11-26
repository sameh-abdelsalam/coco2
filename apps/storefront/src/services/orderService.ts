import { incrementCouponUsage } from './couponService';
import { getSystemProductRaw, getVariantForSelection, isVariantAvailable, fetchProductsFromVps } from './productService';
import { getShippingRateForGovernorate } from './shippingService';
import { validateEgyptianPhone } from '../utils/validation';

export interface SystemCustomer {
  id: string;
  name: string;
  phone: string;
  normalizedPhone?: string;
  email?: string;
  governorate?: string;
  city?: string;
  address?: string;
  tier?: 'Regular' | 'Gold' | 'VIP';
  totalOrders: number;
  totalSpent: number;
  createdAt: string;
  updatedAt: string;
}

export interface WebsiteCheckoutData {
  fullName: string;
  phone: string;
  email?: string;
  governorate: string;
  address: string;
  notes?: string;
  paymentMethod: 'cod' | 'wallet';
  senderPhone?: string;
  transactionId?: string;
  carrierName?: string;
  carrierId?: string;
  couponCode?: string;
  couponDiscountAmount?: number;
  items: {
    productId: string;
    productTitle: string;
    selectedSize: string;
    selectedColorName: string;
    unitPrice: number;
    quantity: number;
    thumbnail?: string;
  }[];
  shippingCost: number;
  paymentDiscount: number;
  itemsSubtotal: number;
  grandTotal: number;
}

const STORAGE_KEY_ORDERS = 'clothing_brand_orders_v4';
const STORAGE_KEY_CUSTOMERS = 'clothing_brand_customers_v4';

function normalizePhone(p: string): string {
  const digits = p.replace(/\D/g, '');
  if (digits.startsWith('20')) return digits.slice(2);
  if (digits.startsWith('0')) return digits;
  return '0' + digits;
}

export async function checkOrderStatusFromBackend(orderIdOrNumber: string): Promise<{ paymentStatus: string; status: string; orderNumber: string; transactionId?: string } | null> {
  // BACKEND_REQUIRED: Order status verification requires the future backend
  return null;
}

export async function fetchOrderDetailsFromBackend(orderIdOrNumber: string): Promise<any | null> {
  // BACKEND_REQUIRED: Order details fetching requires the future backend
  const savedOrders = JSON.parse(localStorage.getItem(STORAGE_KEY_ORDERS) || '[]');
  if (Array.isArray(savedOrders)) {
    const clean = (orderIdOrNumber || '').trim();
    return savedOrders.find((o: any) => o.id === clean || o.orderNumber === clean) || null;
  }
  return null;
}

export async function checkTransactionIdUsed(transactionId: string): Promise<boolean> {
  // BACKEND_REQUIRED: Transaction ID check requires the future backend
  return false;
}

export async function createPendingPaymentRequest(data: {
  senderPhone: string;
  transactionId: string;
  amount: number;
  customerPhone: string;
}): Promise<string | null> {
  // BACKEND_REQUIRED: Payment request creation requires the future backend
  return `req_${Date.now()}`;
}

export async function checkPaymentRequestVerified(
  requestIdOrRecordId: string,
  transactionId: string
): Promise<boolean> {
  // BACKEND_REQUIRED: Payment request verification requires the future backend
  return false;
}

export async function updateWalletPaymentDetails(
  orderId: string,
  senderPhone: string,
  transactionId: string,
  amount: number,
  customerPhone: string,
  orderNumber: string
): Promise<boolean> {
  // BACKEND_REQUIRED: Wallet payment details update requires the future backend
  return false;
}

export async function submitWebsiteOrderToSystem(checkoutData: WebsiteCheckoutData): Promise<{ success: boolean; orderId: string; orderNumber: string; errorMessage?: string }> {
  try {
    const now = new Date().toISOString();
    const phone = checkoutData.phone.trim();

    // Validate main customer phone number
    const phoneVal = validateEgyptianPhone(phone);
    if (!phoneVal.isValid) {
      throw new Error(phoneVal.errorMessage || 'رقم الهاتف غير صحيح');
    }

    if (checkoutData.paymentMethod === 'wallet' && checkoutData.senderPhone) {
      const senderVal = validateEgyptianPhone(checkoutData.senderPhone);
      if (!senderVal.isValid) {
        throw new Error(senderVal.errorMessage || 'رقم الهاتف غير صحيح');
      }
    }

    // Check duplicate transaction ID if wallet payment
    if (checkoutData.paymentMethod === 'wallet' && checkoutData.transactionId) {
      const isUsed = await checkTransactionIdUsed(checkoutData.transactionId);
      if (isUsed) {
        throw new Error('رقم عملية التحويل مستخدم بالفعل في طلب آخر! برجاء إدخال رقم العملية الصحيح');
      }
    }

    const normPhone = normalizePhone(phone);
    const fullName = checkoutData.fullName.trim();
    const nameParts = fullName.split(' ');
    const firstName = nameParts[0] || fullName;
    const lastName = nameParts.slice(1).join(' ') || '';

    // Handle customer record in localStorage
    let customerId = `cust_${Date.now()}`;
    try {
      const customersRaw = localStorage.getItem(STORAGE_KEY_CUSTOMERS);
      let customersList: SystemCustomer[] = customersRaw ? JSON.parse(customersRaw) : [];
      
      const existingCustIndex = customersList.findIndex(
        (c) => c.phone.trim() === phone || (c.normalizedPhone && c.normalizedPhone === normPhone) || normalizePhone(c.phone) === normPhone
      );

      if (existingCustIndex !== -1) {
        customerId = customersList[existingCustIndex].id;
        customersList[existingCustIndex] = {
          ...customersList[existingCustIndex],
          totalOrders: (customersList[existingCustIndex].totalOrders || 0) + 1,
          totalSpent: (customersList[existingCustIndex].totalSpent || 0) + checkoutData.grandTotal,
          updatedAt: now,
        };
      } else {
        const newCustomer: SystemCustomer = {
          id: customerId,
          name: fullName,
          phone: phone,
          normalizedPhone: normPhone,
          email: checkoutData.email,
          governorate: checkoutData.governorate,
          city: checkoutData.governorate,
          address: checkoutData.address,
          tier: 'Regular',
          totalOrders: 1,
          totalSpent: checkoutData.grandTotal,
          createdAt: now,
          updatedAt: now,
        };
        customersList.unshift(newCustomer);
      }
      localStorage.setItem(STORAGE_KEY_CUSTOMERS, JSON.stringify(customersList));
    } catch (e) {
      console.error('Error handling customer storage:', e);
    }

    if (checkoutData.couponCode) {
      incrementCouponUsage(checkoutData.couponCode);
    }

    // Prepare items array for RPC
    const orderItems = checkoutData.items.map((item) => {
      const sysProd = getSystemProductRaw(item.productId);
      const matchedVariant = getVariantForSelection(sysProd, item.selectedSize, item.selectedColorName);

      if (matchedVariant) {
        const avail = isVariantAvailable(matchedVariant, item.quantity);
        if (!avail.isAvailable && matchedVariant.manageInventory !== false && !matchedVariant.allowBackorder) {
          throw new Error(`عفواً! المخزون المتاح للمنتج "${item.productTitle}" (${item.selectedSize} / ${item.selectedColorName}) هو ${avail.stock} قطعة فقط، ولا يكفي لإتمام الطلب`);
        }
      }

      const realVariantId = matchedVariant?.id || `var_${item.productId}_${item.selectedSize}`;

      return {
        variant_id: realVariantId,
        quantity: item.quantity,
        unit_price: item.unitPrice
      };
    });

    // BACKEND_REQUIRED: Permanent server-side order registration requires the future Node.js backend server.
    const realOrderId = `ord_${Date.now()}`;
    const orderNumber = `EG-${Math.floor(100000 + Math.random() * 900000)}`;

    const systemOrder = {
      id: realOrderId,
      orderNumber: orderNumber,
      salesChannel: 'online_store',
      status: 'new',
      fulfillmentStatus: 'not_fulfilled',
      paymentStatus: checkoutData.paymentMethod === 'wallet' ? 'payment_pending' : 'not_paid',
      paymentMethod: checkoutData.paymentMethod,
      senderPhone: checkoutData.senderPhone || '',
      transactionId: checkoutData.transactionId || '',
      customerId: customerId,
      customerName: fullName,
      customerPhone: phone,
      customerEmail: checkoutData.email || '',
      shippingAddress: {
        firstName: firstName,
        lastName: lastName,
        phone: phone,
        email: checkoutData.email || '',
        addressLine1: checkoutData.address,
        city: checkoutData.governorate,
        province: checkoutData.governorate,
      },
      items: checkoutData.items,
      subtotal: checkoutData.itemsSubtotal,
      discountAmount: (checkoutData.paymentDiscount || 0) + (checkoutData.couponDiscountAmount || 0),
      couponCode: checkoutData.couponCode || undefined,
      shippingFee: checkoutData.shippingCost,
      totalAmount: checkoutData.grandTotal,
      paidAmount: rpcRes.payment_status === 'paid' ? checkoutData.grandTotal : 0,
      pendingBalance: rpcRes.payment_status === 'paid' ? 0 : checkoutData.grandTotal,
      createdAt: now,
      updatedAt: now,
    };

    // Save order locally for client sync
    const existingOrdersRaw = localStorage.getItem(STORAGE_KEY_ORDERS);
    let ordersList = existingOrdersRaw ? JSON.parse(existingOrdersRaw) : [];
    ordersList.unshift(systemOrder);
    localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(ordersList));

    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('egy_order_created', { detail: systemOrder }));

    return {
      success: true,
      orderId: realOrderId,
      orderNumber,
    };
  } catch (err: any) {
    console.error('Error submitting order to system:', err);
    return {
      success: false,
      orderId: '',
      orderNumber: '',
      errorMessage: err?.message || 'حدث خطأ في تقديم الطلب',
    };
  }
}
