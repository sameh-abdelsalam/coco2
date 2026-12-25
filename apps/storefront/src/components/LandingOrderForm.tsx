// The order form a landing page places with data-coco-order-form="<product id>" (owner 2026-12-08):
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

/** What a theme may set on the form's element: its own words for the buttons. */
export interface FormLabels {
  buyLabel?: string;
  addLabel?: string;
}

/** The labels written on a data-coco-order-form element. */
export const formLabels = (node: HTMLElement): FormLabels => ({
  buyLabel: node.getAttribute('data-buy-label')?.trim().slice(0, 40) || undefined,
  addLabel: node.getAttribute('data-add-label')?.trim().slice(0, 40) || undefined,
});

const Form: React.FC<{ product: WebsiteProduct; onOrderCompleted: (n: string) => void } & FormLabels> = ({ product, onOrderCompleted, ...labels }) => {
  const choice = useVariantChoice(product);
  const checkout = useCheckout(1, onOrderCompleted, product.id);
  // After an order the cart is gone while the browser still remembers the last step.
  const step = checkout.cart?.items.length ? checkout.step : 1;
  return (
    <div dir="rtl" data-coco-part="order-form" className="w-full text-(--coco-text)">
      {step === 1 && <ProductPurchase product={product} choice={choice} onOpenCheckout={() => checkout.setStep(2)} {...labels} />}
      {step === 2 && (
        <div data-coco-part="form-delivery">
          <DeliveryStep checkout={checkout} />
        </div>
      )}
      {step === 3 && (
        <div data-coco-part="form-payment">
          <PaymentStep checkout={checkout} />
        </div>
      )}
    </div>
  );
};

export const LandingOrderForm: React.FC<{ productId: string; onOrderCompleted: (n: string) => void } & FormLabels> = ({ productId, onOrderCompleted, ...labels }) => {
  const product = getLiveWebsiteProductById(productId);
  if (!product) return null; // a hidden or deleted product shows no form
  return <Form key={product.id} product={product} onOrderCompleted={onOrderCompleted} {...labels} />;
};
