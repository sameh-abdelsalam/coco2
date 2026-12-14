/** The store currency: Egyptian pound. */
export const CURRENCY = 'ج.م';

/**
 * Formats an amount as "1,250 ج.م", piasters only when there are any ("350.5 ج.م"): the same text as
 * the server's `money.Piasters.Format`, so at most two decimals and never "-0". Callers take the
 * absolute value first when they need to.
 */
export const formatMoney = (n: number) => {
  const piasters = Number.isFinite(n) ? Math.round(n * 100) / 100 || 0 : 0;
  return `${piasters.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${CURRENCY}`;
};
