/**
 * The one look of the floating bars at the bottom of the screen: the table bulk-action bar
 * (`FloatingActionBar`) and the form save bar (`FormActions`). Solid brand green, a dark drop
 * shadow (never a colored glow) and no border, 15px corners on the bar and its buttons (`rounded-bar`, owner, 2026-11-29).
 */
export const floatingBarCls = 'rounded-bar bg-[#0F9D58] shadow-[0_8px_20px_-6px_rgba(23,33,47,0.45)]';

/** A button inside a floating bar: white with dark text, the bar's 15px radius. */
export const floatingBarBtnCls =
  'motion-micro motion-press inline-flex items-center justify-center gap-1.5 rounded-bar bg-white text-[#333333] hover:bg-[#EAF7F0] text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
