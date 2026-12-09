export type ConfirmWay = 'quick' | 'official';

/** The ways order confirmations can be sent; only the official one opens (owner, 2026-12-09: CoCo Done parked, its code kept). */
export const WAY_NAMES: Record<ConfirmWay, string> = { quick: 'الربط السريع لواتساب', official: 'الربط المعتمد من Meta' };
