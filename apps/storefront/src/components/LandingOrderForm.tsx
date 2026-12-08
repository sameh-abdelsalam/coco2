// The order form a landing page places with data-koko-order-form="<product id>" (owner 2026-12-08):
// the product's choices and quantity, then the store's own delivery and payment steps, all on the
// page. Prices, shipping and payment come from the server cart, like every other checkout.

import React from 'react';
import { getLiveWebsiteProductById } from '../services/productService';
import { ProductPurchase } from './product/ProductPurchase';
import { useVariantChoice } from './product/use-variant-choice';
import { DeliveryStep } from './cart/DeliveryStep';
import { PaymentStep } from './cart/PaymentStep';
import { useCheckout } from './cart/use-checkout';
import type { WebsiteProduct } from '../services/productService';

const Form: React.FC<{ product: WebsiteProduct; onOrderCompleted: (n: string) => void }> = ({ product, onOrderCompleted }) => {
  const choice = useVariantChoice(product);
  const checkout = useCheckout(1, onOrderCompleted);
  return (
    <div dir="rtl" data-koko-part="order-form" className="w-full text-white">
      {checkout.step === 1 && <ProductPurchase product={product} choice={choice} onOpenCheckout={() => checkout.setStep(2)} />}
      {checkout.step === 2 && <DeliveryStep checkout={checkout} />}
      {checkout.step === 3 && <PaymentStep checkout={checkout} />}
    </div>
  );
};

export const LandingOrderForm: React.FC<{ productId: string; onOrderCompleted: (n: string) => void }> = ({ productId, onOrderCompleted }) => {
  const product = getLiveWebsiteProductById(productId);
  if (!product) return null; // a hidden or deleted product shows no form
  return <Form key={product.id} product={product} onOrderCompleted={onOrderCompleted} />;
};
