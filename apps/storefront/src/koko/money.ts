/** Amount in Egyptian pounds as the store shows it: "1,450 ج.م". */
export const formatEGP = (amount: number) =>
  `${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م`;
