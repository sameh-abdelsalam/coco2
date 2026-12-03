/**
 * The look of what floats at the bottom of the screen (owner, 2026-11-29, reworked 2026-12-04):
 * solid green, a dark green border, the one light shadow every container gets (from the container
 * rule in index.css), and 15px corners (`rounded-bar`). Whatever sits inside a floating bar is
 * white with black text, so the bar reads as one green block holding white buttons.
 */
const floatEdge = 'border border-[#0F7A38]';

/** The table bulk-action bar (`FloatingActionBar`): a solid green panel. */
export const floatingBarCls = `rounded-bar bg-[#1DB954] ${floatEdge}`;

const floatingBtnBase = 'motion-micro motion-press inline-flex items-center justify-center gap-1.5 h-10 rounded-bar text-sm cursor-pointer disabled:cursor-not-allowed';

/**
 * The save button of a form, floating on its own with no bar behind it: solid green with black
 * text (white on #1DB954 is too faint). Floating buttons are never see-through, not even while
 * disabled (owner, 2026-11-29).
 */
export const floatingSaveBtnCls = `${floatingBtnBase} px-5 bg-[#1DB954] text-[#000000] border border-[#0F7A38] hover:bg-[#1ED760]`;

/** The cancel button of a form, floating next to save: white with a dark border and black text. */
export const floatingCancelBtnCls = `${floatingBtnBase} px-4 bg-white text-[#000000] border border-[#D4D4D4] hover:bg-[#F2F2F2]`;
