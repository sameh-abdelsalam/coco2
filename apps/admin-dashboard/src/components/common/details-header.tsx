import React from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from 'cn';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';

/** Header buttons of a record's own page: clear on white (owner, 2026-11-28). Edit is the main one; delete is red. */
const actionBtn = 'motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3.5 rounded-control border text-xs cursor-pointer';
export const detailsPrimaryBtn = cn(actionBtn, 'bg-[#3A4EFB] border-[#3A4EFB] text-white hover:bg-[#33A4FA] hover:border-[#3A4EFB]');
export const detailsSecondaryBtn = cn(actionBtn, 'bg-[#F1F2F8] border-[#DEE0ED] text-[#252943] hover:bg-[#F1F2F8]');
export const detailsDangerBtn = cn(actionBtn, 'bg-[#F1F2F8] border-[#252943] text-[#252943] hover:bg-[#F1F2F8]');

/**
 * The top card of every record's own page (order, product, customer): a picture or icon, the
 * record's title with a copy button, a line under it, the actions on the other side, and below them
 * whatever the page shows first (statuses, totals, a warning).
 */
export function DetailsHeader({
  media,
  title,
  titleMono,
  copyLabel,
  subtitle,
  actions,
  children,
}: {
  media?: React.ReactNode;
  title: string;
  /** The title is a record number (written left to right in the number font). */
  titleMono?: boolean;
  /** Copy button's label, for example "نسخ رقم الطلب"; no button without it. */
  copyLabel?: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const { copy, isCopied } = useCopyToClipboard();
  return (
    <section className="motion-enter bg-white rounded-surface border border-[#DEE0ED] shadow-xs p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {media}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className={cn('text-base sm:text-lg font-bold text-[#252943]', titleMono && 'font-mono')} dir={titleMono ? 'ltr' : undefined}>
                {title}
              </h2>
              {copyLabel && (
                <button
                  type="button"
                  onClick={() => copy(title, 'details-title')}
                  title={copyLabel}
                  aria-label={copyLabel}
                  className="motion-micro p-1.5 rounded-icon text-[#252943] cursor-pointer"
                >
                  {isCopied('details-title') ? <Check className="w-3.5 h-3.5 text-[#252943]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
            {subtitle && <p className="text-xs text-[#252943]">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
