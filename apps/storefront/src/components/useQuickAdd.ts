// The "السلة" button on product cards. A product with one choice goes straight to the cart;
// a product with several choices opens its page so the customer picks one.

import { useToast } from '../context/ToastContext';
import { addToCart } from '../services/cartService';
import { isBuyable, singleVariant, WebsiteProduct } from '../services/productService';

// One add per product at a time across every card: a double tap on «السلة» adds one piece,
// not two (the button itself carries no disabled state).
const adding = new Set<string>();

export function useQuickAdd(onSelectProduct?: (id: string) => void) {
  const { showToast } = useToast();

  return async (product: WebsiteProduct) => {
    if (!product.available) {
      showToast('عفواً، المنتج غير متوفر حالياً', 'warning');
      return;
    }
    const variant = singleVariant(product);
    if (!variant) {
      showToast('اختر النوع المناسب من صفحة المنتج', 'info');
      onSelectProduct?.(product.id);
      return;
    }
    if (!isBuyable(variant)) {
      showToast('عفواً، المنتج غير متوفر حالياً', 'warning');
      return;
    }
    if (adding.has(product.id)) return;
    adding.add(product.id);
    try {
      const problem = await addToCart(product.id, variant.id, 1);
      showToast(problem || 'تم إضافة المنتج للسلة بنجاح', problem ? 'warning' : 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إضافة المنتج للسلة', 'error');
    } finally {
      adding.delete(product.id);
    }
  };
}
