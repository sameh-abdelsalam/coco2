import React from 'react';
import { formatEGP } from '../../koko/money';
import type { Cart } from '../../koko/types';

interface OrderSummaryProps {
  cart: Cart;
  customer: string;
  governorate: string;
}

const Row: React.FC<{ label: string; value: string; accent?: boolean }> = ({ label, value, accent }) => (
  <div className={`flex justify-between ${accent ? 'text-[#d8f946]' : ''}`}>
    <span>{label}</span>
    <span className={accent ? 'font-bold' : 'font-bold text-white'}>{value}</span>
  </div>
);

/** The order's money exactly as the server priced it. */
export const OrderSummary: React.FC<OrderSummaryProps> = ({ cart, customer, governorate }) => {
  const t = cart.totals;
  return (
    <div className="p-4 rounded-2xl bg-[#121214] border border-white/5 space-y-2 text-xs sm:text-sm text-neutral-300">
      <div className="flex justify-between">
        <span>الاسم والموبايل:</span>
        <strong className="text-white">{customer}</strong>
      </div>
      <Row label="إجمالي سعر القطع:" value={formatEGP(t.products)} />
      <Row
        label={`مصاريف الشحن${governorate ? ` (${governorate})` : ''}:`}
        value={t.freeShipping ? 'مجاني' : formatEGP(t.shipping)}
      />
      {t.codeDiscount > 0 && <Row label={`خصم كود الخصم (${cart.coupon}):`} value={`-${formatEGP(t.codeDiscount)}`} accent />}
      {t.prepaidDiscount > 0 && <Row label="خصم الدفع المسبق:" value={`-${formatEGP(t.prepaidDiscount)}`} accent />}
      {t.codFee > 0 && <Row label="رسوم الدفع عند الاستلام:" value={formatEGP(t.codFee)} />}
      {t.extraFee > 0 && <Row label="رسوم وسيلة الدفع:" value={formatEGP(t.extraFee)} />}
      <div className="flex justify-between pt-2 border-t border-white/10 text-base sm:text-lg font-extrabold text-white">
        <span>الإجمالي النهائي المستحق:</span>
        <span className="text-[#d8f946]">{formatEGP(t.total)}</span>
      </div>
      {t.payNow > 0 && (
        <>
          <Row label="المطلوب تحويله الآن:" value={formatEGP(t.payNow)} accent />
          {t.payOnDelivery > 0 && <Row label="المتبقي عند الاستلام:" value={formatEGP(t.payOnDelivery)} />}
        </>
      )}
    </div>
  );
};
