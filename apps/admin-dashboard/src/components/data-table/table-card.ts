/**
 * The card around every data table (owner, 2026-11-29): white, a border on every side, the shadow
 * and the 7px radius. `table-card` (in `index.css`) reserves room for a full page of
 * `TABLE_PAGE_SIZE` rows, with the pagination at the bottom, so the page never jumps in height.
 * Change the look and the page size here only.
 */
export const TABLE_CARD = 'table-card w-full bg-white rounded-icon border border-[#C8C8C8] shadow-xs overflow-hidden';

/** Rows on one page of every paginated table (orders, products, customers...); the API default too. */
export const TABLE_PAGE_SIZE = 30;
