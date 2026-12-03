/**
 * The card around every data table (owner, 2026-11-29, reworked 2026-12-04): white, a 1px
 * #D4D4D4 border on every side, a 3px dark green bottom line, the one light shadow every
 * container gets (both from the container rule in index.css), and the 7px radius. It is as tall
 * as its rows: at least one row (the empty or loading row), at most a page of `TABLE_PAGE_SIZE`
 * rows. Change the look and the page size here only.
 */
export const TABLE_CARD = 'w-full bg-white rounded-icon border border-[#D4D4D4] overflow-hidden';

/** Rows on one page of every paginated table (orders, products, customers...); the API default too. */
export const TABLE_PAGE_SIZE = 30;
