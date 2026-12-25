/**
 * The card around every data table (owner, 2026-11-29): white, a border on every side, the shadow
 * and the 7px radius. It is as tall as its rows: at least one row (the empty or loading row), at
 * most a page of `TABLE_PAGE_SIZE` rows. On a phone the frame goes and each row is a
 * card (`DataTable`). Change the look and the page size here only.
 */
export const TABLE_CARD =
  'w-full bg-[var(--c-surface)] rounded-icon border border-[var(--c-line)] shadow-xs overflow-hidden max-md:border-0 max-md:shadow-none max-md:bg-transparent max-md:overflow-visible';

/** Rows on one page of every paginated table (orders, products, customers...); the API default too. */
export const TABLE_PAGE_SIZE = 30;
