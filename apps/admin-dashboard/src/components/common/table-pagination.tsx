import React from 'react';
import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';

/** Table footer: "showing x of y" (plus an optional suffix) and page numbers. */
export const TablePagination: React.FC<{
  page: number;
  totalPages: number;
  onPage: (n: number) => void;
  shown: number;
  total: number;
  noun: string;
  suffix?: React.ReactNode;
  summaryClassName?: string;
}> = ({ page, totalPages, onPage, shown, total, noun, suffix, summaryClassName }) => {
  const pages = Math.max(totalPages, 1);
  const current = Math.min(Math.max(page, 1), pages);
  return (
    <div className="p-3.5 max-md:mt-2 max-md:rounded-icon max-md:border border-t border-[var(--c-line-strong)] bg-[var(--c-brand-soft)] flex flex-col sm:flex-row items-center justify-between text-xs text-[var(--c-text-2)] gap-3">
      <span className={summaryClassName}>
        عرض {shown} من أصل {total} {noun}
        {suffix}
      </span>
      <Pagination className="mx-0 w-auto justify-center sm:justify-end">
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious
              href="#"
              onClick={(e) => {
                e.preventDefault();
                if (current > 1) onPage(current - 1);
              }}
              aria-disabled={current === 1 || undefined}
              tabIndex={current === 1 ? -1 : undefined}
              className={current === 1 ? 'pointer-events-none opacity-40 cursor-not-allowed' : ''}
            />
          </PaginationItem>
          {Array.from({ length: pages }, (_, i) => i + 1)
            .filter((n) => pages <= 5 || n === 1 || n === pages || Math.abs(n - current) <= 1)
            .map((n, i, arr) => (
              <React.Fragment key={n}>
                {i > 0 && n - arr[i - 1] > 1 && (
                  <PaginationItem>
                    <PaginationEllipsis />
                  </PaginationItem>
                )}
                <PaginationItem>
                  <PaginationLink
                    href="#"
                    isActive={current === n}
                    aria-label={`الصفحة ${n}`}
                    onClick={(e) => {
                      e.preventDefault();
                      if (n !== current) onPage(n);
                    }}
                  >
                    {n}
                  </PaginationLink>
                </PaginationItem>
              </React.Fragment>
            ))}
          <PaginationItem>
            <PaginationNext
              href="#"
              onClick={(e) => {
                e.preventDefault();
                if (current < pages) onPage(current + 1);
              }}
              aria-disabled={current >= pages || undefined}
              tabIndex={current >= pages ? -1 : undefined}
              className={current >= pages ? 'pointer-events-none opacity-40 cursor-not-allowed' : ''}
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </div>
  );
};
