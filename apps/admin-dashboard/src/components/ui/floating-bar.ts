/**
 * The look of what floats at the bottom of the screen (owner, 2026-11-29): a dark drop shadow
 * (never a colored glow), no dark border, and 15px corners (`rounded-bar`).
 */
const floatShadow = 'shadow-[0_8px_20px_-6px_rgba(23,33,47,0.45)]';

/** The table bulk-action bar (`FloatingActionBar`): solid brand green. */
export const floatingBarCls = `rounded-bar bg-[#F1F2F8] ${floatShadow}`;

const floatingBtnBase = `motion-micro motion-press inline-flex items-center justify-center gap-1.5 h-10 rounded-bar text-sm cursor-pointer disabled:cursor-not-allowed ${floatShadow}`;

/**
 * The save button of a form, floating on its own with no bar behind it: solid green, white text.
 * Floating buttons are never see-through, not even while disabled (owner, 2026-11-29).
 */
export const floatingSaveBtnCls = `${floatingBtnBase} px-5 bg-[#3A4EFB] text-white hover:bg-[#33A4FA]`;

/** The cancel button of a form, floating next to save: white with the strong border and dark text. */
export const floatingCancelBtnCls = `${floatingBtnBase} px-4 bg-white text-[#252943] border border-[#33A4FA] hover:bg-[#F1F2F8]`;
