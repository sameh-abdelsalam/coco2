/** The store currency: Egyptian pound. */
export const CURRENCY = 'ج.م';

/** Formats an amount as "1,250 ج.م". Callers round or take the absolute value first when they need to. */
export const formatMoney = (n: number) => `${n.toLocaleString('en-US')} ${CURRENCY}`;
