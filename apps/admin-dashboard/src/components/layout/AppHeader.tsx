import { notify, openPage } from '@/lib/notify';
import { pageOfNumber, parseNumber } from '@/lib/record-numbers';
import { latinDigits } from '@/lib/csv';
import { useEffect, useRef, useState } from 'react';
import { cn } from 'cn';
import { ArrowRight, Moon, Search, Sun, X } from 'lucide-react';
import { useColorMode } from '@/lib/color-mode';
import { NotificationsBell } from './NotificationsBell';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Separator } from '@/components/ui/separator';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useHeaderLines } from '@/hooks/use-section-title';
import type { PageMeta } from '@/lib/page-metadata';

/**
 * Global sticky header: back button (sub-pages only), sidebar toggle, page title and description
 * on the right; global search and notifications on the left. The search opens any record by its
 * number (unified numbering, lib/record-numbers.ts) and searches the orders for other text.
 */
export function AppHeader({ meta, onBack }: { meta: PageMeta; onBack: (pageId: string) => void }) {
  const [searchTerm, setSearchTerm] = useState('');
  // On a phone there is no room beside the title: a button opens the search in a line of its own.
  const [searching, setSearching] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (searching) field.current?.focus();
  }, [searching]);
  const { light, toggle } = useColorMode();
  const { title, description } = useHeaderLines(meta);
  useDocumentTitle(title);
  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--c-line)] bg-[var(--c-surface)] px-3 sm:px-4">
      <div className="flex items-center gap-3 min-w-0">
        {meta.backTo && (
          <button
            type="button"
            onClick={() => onBack(meta.backTo!)}
            aria-label="العودة"
            title="العودة"
            className="motion-micro motion-press w-9 h-9 shrink-0 rounded-icon border border-[var(--c-line-strong)] bg-[var(--c-surface)] hover:bg-[var(--c-brand-soft)] text-[var(--c-text)] flex items-center justify-center cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
        {/* On mobile the sidebar is a hidden sheet, so the header keeps a button to open it. */}
        <SidebarTrigger className="md:hidden size-10 -mr-1 text-[var(--c-text)] hover:text-[var(--c-brand)] hover:bg-[var(--c-brand-soft)] rounded-control" />
        <Separator orientation="vertical" className="md:hidden h-6 bg-[var(--c-line)]" />
        <div className="flex min-w-0 flex-col justify-center text-right">
          <h1 className="truncate text-sm sm:text-base font-bold text-[var(--c-text)] leading-tight">{title}</h1>
          <p className="text-[11px] text-[var(--c-text-2)] leading-tight truncate max-w-[220px] lg:max-w-md hidden md:block mt-0.5">{description}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setSearching(!searching)}
          aria-expanded={searching}
          aria-label={searching ? 'إغلاق البحث' : 'فتح البحث'}
          className="sm:hidden motion-micro motion-press w-9 h-9 shrink-0 rounded-icon border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-[var(--c-text)] flex items-center justify-center cursor-pointer"
        >
          {searching ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
        </button>
        <div
          className={cn(
            'sm:relative sm:block sm:w-64 lg:w-80',
            searching
              ? 'motion-enter max-sm:absolute max-sm:inset-x-0 max-sm:top-full max-sm:border-b max-sm:border-[var(--c-line)] max-sm:bg-[var(--c-surface)] max-sm:p-2'
              : 'hidden',
          )}
        >
          <Search className="absolute right-3 max-sm:right-5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--c-muted)]" />
          <input
            ref={field}
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              // Arabic-Indic digits typed (OR-١٠٤٠١, a phone) are read as English ones.
              const term = latinDigits(searchTerm).trim();
              if (e.key !== 'Enter' || e.nativeEvent.isComposing || !term) return;
              // A number (OR-10401, CU-1001, ...) opens its record; other text searches the orders.
              const number = parseNumber(term);
              const page = number ? pageOfNumber(number) : `/orders?q=${encodeURIComponent(term)}`;
              if (!page) return void notify.info('لا توجد صفحة لهذا الرقم', { description: number ?? term });
              openPage(page);
              setSearchTerm('');
              setSearching(false);
            }}
            placeholder="ابحث برقم أي عملية (OR-10401، CU-1001) أو عن طلب"
            aria-label="البحث العام"
            className="motion-micro w-full h-9 pr-9 pl-3 rounded-container bg-[var(--c-surface)] border border-[var(--c-line)] text-xs text-[var(--c-text)] placeholder:text-[var(--c-muted)] focus:border-[var(--c-brand)] focus:ring-1 focus:ring-[var(--c-brand)] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={toggle}
          aria-label={light ? 'الوضع الليلي' : 'الوضع النهاري'}
          title={light ? 'الوضع الليلي' : 'الوضع النهاري'}
          className="motion-micro motion-press w-9 h-9 shrink-0 rounded-icon border border-[var(--c-line-strong)] bg-[var(--c-surface)] hover:bg-[var(--c-brand-soft)] text-[var(--c-text)] flex items-center justify-center cursor-pointer"
        >
          {light ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>
        <NotificationsBell />
      </div>
    </header>
  );
}
