import React from 'react';
import { formatEGP } from '../../coco/money';
import type { Cart } from '../../coco/types';

const Row: React.FC<{ label: string; value: string; accent?: boolean }> = ({ label, value, accent }) => (
  <div className={`flex justify-between gap-3 ${accent ? 'text-(--coco-accent)' : ''}`}>
    <span>{label}</span>
    <span className={`font-medium shrink-0 ${accent ? '' : 'text-(--coco-text)'}`}>{value}</span>
  </div>
);

/** The order's money exactly as the server priced it, the same in every step. */
export const OrderSummary: React.FC<{ cart: Cart }> = ({ cart }) => {
  const t = cart.totals;
  const unpriced = !cart.governorate || !!cart.problems.governorate; // the server's 0 is then «no price», not free
  const shipping = !cart.governorate ? 'تُحسب بعد اختيار المحافظة' : unpriced ? 'لم تُحدد بعد' : t.freeShipping || t.shipping === 0 ? 'مجاني' : formatEGP(t.shipping);
  return (
    <div className="p-4 rounded-(--coco-radius) bg-(--coco-surface-2) border border-(--coco-line) space-y-2.5 text-sm text-(--coco-text-2)">
      <Row label="سعر المنتجات" value={formatEGP(t.products)} />
      <Row label={`الشحن${cart.governorate ? ` إلى ${cart.governorate}` : ''}`} value={shipping} />
      {t.codeDiscount > 0 && <Row label={`كود الخصم ${cart.coupon}`} value={`-${formatEGP(t.codeDiscount)}`} accent />}
      {t.prepaidDiscount > 0 && <Row label="خصم الدفع المسبق" value={`-${formatEGP(t.prepaidDiscount)}`} accent />}
      {t.codFee > 0 && <Row label="رسوم الدفع عند الاستلام" value={formatEGP(t.codFee)} />}
      {t.extraFee > 0 && <Row label="رسوم وسيلة الدفع" value={formatEGP(t.extraFee)} />}
      <div className="flex justify-between gap-3 pt-2.5 border-t border-(--coco-line) text-lg font-bold text-(--coco-text)">
        <span>{unpriced ? 'الإجمالي قبل الشحن' : 'الإجمالي'}</span>
        <span className="text-(--coco-accent)">{formatEGP(t.total)}</span>
      </div>
      {t.payNow > 0 && (
        <>
          <Row label="المطلوب تحويله الآن" value={formatEGP(t.payNow)} accent />
          {t.payOnDelivery > 0 && <Row label="المتبقي عند الاستلام" value={formatEGP(t.payOnDelivery)} />}
        </>
      )}
    </div>
  );
};
