/**
 * The look of the one thing that still floats at the bottom of the screen: the table's bulk-action
 * bar. Save and cancel no longer float (owner, 2026-12-04): they sit inside the card they belong to,
 * or at the end of the page's own group of settings. Their look is in `common/form.tsx`.
 */
const floatShadow = 'shadow-[0_8px_20px_-6px_rgba(23,33,47,0.45)]';

/** The table bulk-action bar (`FloatingActionBar`): solid brand green. */
export const floatingBarCls = `rounded-bar bg-[var(--c-brand)] ${floatShadow}`;
