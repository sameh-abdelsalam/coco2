import { notify, openPage } from '@/lib/notify';
import { pageOfNumber, parseNumber } from '@/lib/record-numbers';
import { latinDigits } from '@/lib/csv';
import { useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { NotificationsBell } from './NotificationsBell';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Separator } from '@/components/ui/separator';
import type { PageMeta } from '@/lib/page-metadata';

/**
 * Global sticky header: back button (sub-pages only), sidebar toggle, page title and description
 * on the right; global search and notifications on the left. The search opens any record by its
 * number (unified numbering, lib/record-numbers.ts) and searches the orders for other text.
 */
export function AppHeader({ meta, onBack }: { meta: PageMeta; onBack: (pageId: string) => void }) {
  const [searchTerm, setSearchTerm] = useState('');
  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#C8C8C8] bg-white px-3 sm:px-4">
      <div className="flex items-center gap-3 min-w-0">
        {meta.backTo && (
          <button
            type="button"
            onClick={() => onBack(meta.backTo!)}
            aria-label="العودة"
            title="العودة"
            className="motion-micro motion-press w-9 h-9 shrink-0 rounded-icon border border-[#A8A8A8] bg-white hover:bg-[#EAF7F0] text-[#333333] flex items-center justify-center cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
        {/* On mobile the sidebar is a hidden sheet, so the header keeps a button to open it. */}
        <SidebarTrigger className="md:hidden -mr-1 text-[#333333] hover:text-[#0B5E3B] hover:bg-[#EAF7F0] rounded-control" />
        <Separator orientation="vertical" className="md:hidden h-6 bg-[#C8C8C8]" />
        <div className="flex min-w-0 flex-col justify-center text-right">
          <h1 className="truncate text-sm sm:text-base font-bold text-[#333333] leading-tight">{meta.title}</h1>
          <p className="text-[11px] text-[#555555] leading-tight truncate max-w-[220px] lg:max-w-md hidden md:block mt-0.5">{meta.description}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div className="relative w-36 min-[420px]:w-44 sm:w-64 lg:w-80">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#737373]" />
          <input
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
            }}
            placeholder="ابحث برقم أي عملية (OR-10401، CU-1001) أو عن طلب"
            aria-label="البحث العام"
            className="motion-micro w-full h-9 pr-9 pl-3 rounded-container bg-white border border-[#C8C8C8] text-xs text-[#333333] placeholder:text-[#737373] focus:border-[#0F9D58] focus:ring-1 focus:ring-[#0F9D58] focus:outline-none"
          />
        </div>
        <NotificationsBell />
      </div>
    </header>
  );
}
