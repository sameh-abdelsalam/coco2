import { WebsiteProduct, getVariantForSelection, isVariantAvailable } from './productService';

export interface CartItem {
  product: WebsiteProduct;
  quantity: number;
  selectedSize: string;
  selectedColorName: string;
  variantId?: string;
  variantCode?: string;
  barcode?: string;
  sku?: string;
  unitCostPrice?: number;
  unitPrice?: number;
  unitComparePrice?: number;
  variantImage?: string;
  selectedOptions?: Record<string, string>;
}

export interface CartOperationResult {
  items: CartItem[];
  success: boolean;
  message?: string;
}

const STORAGE_KEY_CART = 'egy_order_cart_v1';

export function getStoredCartItems(): CartItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CART);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((item) => item && item.product && item.product.id);
      }
    }
  } catch (e) {}
  return [];
}

export function saveCartItems(items: CartItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_CART, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent('egy_cart_updated', { detail: items }));
  } catch (e) {}
}

export function addProductToCart(
  product: WebsiteProduct,
  selectedSize: string,
  selectedColorName: string,
  quantity: number = 1,
  customOptions?: Record<string, string>
): CartOperationResult {
  const current = getStoredCartItems();
  const rawSys = product.rawSystemProduct || product;
  const variant = getVariantForSelection(rawSys, selectedSize, selectedColorName, customOptions);
  
  const existingIdx = current.findIndex(
    (item) =>
      item.product.id === product.id &&
      item.selectedSize === selectedSize &&
      item.selectedColorName === selectedColorName &&
      (variant?.id ? item.variantId === variant.id : true)
  );

  const currentQtyInCart = existingIdx >= 0 ? current[existingIdx].quantity : 0;
  const totalRequestedQty = currentQtyInCart + quantity;

  const avail = isVariantAvailable(variant, rawSys);

  if (!avail.isAvailable) {
    return {
      items: current,
      success: false,
      message: avail.stock <= 0
        ? 'عفواً، هذا المتغير غير متوفر حالياً بالمخزن'
        : `عفواً، الكمية المتاحة بالمخزن ${avail.stock} قطعة فقط`
    };
  }

  const maxAllowed = avail.stock > 0 ? avail.stock : 9999;
  const targetQty = Math.min(maxAllowed, totalRequestedQty);

  if (targetQty <= currentQtyInCart || targetQty <= 0) {
    return {
      items: current,
      success: false,
      message: avail.stock <= 0
        ? 'عفواً، هذا المنتج غير متوفر حالياً بالمخزن'
        : `عفواً، وصلت للحد الأقصى المتاح بالمخزن (${avail.stock} قطعة)`
    };
  }

  const effectiveVariantId = variant?.id || variant?.code || `VAR-${product.id}`;
  const effectiveVariantCode = variant?.code || variant?.id || 'EGY-ORDER-VAR-000001';
  const effectiveBarcode = variant?.barcode || 'EGY-ORDER-BAR-000001';
  const effectiveSku = variant?.sku || product.sku || 'PRD-SKU';
  const effectiveCostPrice = variant?.costPrice !== undefined ? variant.costPrice : (product.rawSystemProduct?.costPrice || 0);
  const effectivePrice = variant?.price !== undefined ? variant.price : product.price;
  const effectiveComparePrice = variant?.compareAtPrice !== undefined ? variant.compareAtPrice : product.originalPrice;
  const effectiveImage = variant?.image || product.images?.[0] || product.thumbnail;

  let updated: CartItem[];
  if (existingIdx >= 0) {
    updated = [...current];
    updated[existingIdx].quantity = targetQty;
    updated[existingIdx].product = product;
    updated[existingIdx].variantId = effectiveVariantId;
    updated[existingIdx].variantCode = effectiveVariantCode;
    updated[existingIdx].barcode = effectiveBarcode;
    updated[existingIdx].sku = effectiveSku;
    updated[existingIdx].unitCostPrice = effectiveCostPrice;
    updated[existingIdx].unitPrice = effectivePrice;
    updated[existingIdx].unitComparePrice = effectiveComparePrice;
    updated[existingIdx].variantImage = effectiveImage;
  } else {
    updated = [
      ...current,
      {
        product,
        quantity: targetQty,
        selectedSize: selectedSize || (product.sizes?.[0] || 'افتراضي'),
        selectedColorName: selectedColorName || (product.colors?.[0]?.name || 'افتراضي'),
        variantId: effectiveVariantId,
        variantCode: effectiveVariantCode,
        barcode: effectiveBarcode,
        sku: effectiveSku,
        unitCostPrice: effectiveCostPrice,
        unitPrice: effectivePrice,
        unitComparePrice: effectiveComparePrice,
        variantImage: effectiveImage,
        selectedOptions: variant?.options || customOptions || { المقاس: selectedSize, اللون: selectedColorName },
      },
    ];
  }

  saveCartItems(updated);
  return { items: updated, success: true };
}

export function updateCartItemQuantity(index: number, delta: number): CartOperationResult {
  const current = getStoredCartItems();
  if (!current[index]) return { items: current, success: false };

  const item = current[index];
  const rawSys = item.product.rawSystemProduct || item.product;
  const variant = getVariantForSelection(rawSys, item.selectedSize, item.selectedColorName);
  
  const requestedQty = item.quantity + delta;

  if (requestedQty <= 0) {
    const updated = current.filter((_, i) => i !== index);
    saveCartItems(updated);
    return { items: updated, success: true };
  }

  const avail = isVariantAvailable(variant, requestedQty, rawSys);

  if (delta > 0 && !avail.isAvailable && avail.manageInventory !== false && !avail.allowBackorder) {
    return {
      items: current,
      success: false,
      message: `عفواً، الكمية المتاحة بالمخزن ${avail.stock} قطعة فقط`
    };
  }

  const maxAllowed = (!avail.manageInventory || avail.allowBackorder) ? 9999 : avail.stock;
  const finalQty = Math.min(maxAllowed, requestedQty);

  if (finalQty <= 0) {
    const updated = current.filter((_, i) => i !== index);
    saveCartItems(updated);
    return { items: updated, success: true };
  }

  const updated = [...current];
  updated[index].quantity = finalQty;
  saveCartItems(updated);
  return { items: updated, success: true };
}

export function removeCartItem(index: number): CartItem[] {
  const current = getStoredCartItems();
  const updated = current.filter((_, i) => i !== index);
  saveCartItems(updated);
  return updated;
}

export function clearCart(): void {
  saveCartItems([]);
}
