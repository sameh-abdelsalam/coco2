import React from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from 'cn';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useSectionTitle } from '@/hooks/use-section-title';
import { Card } from '@/components/ui/card';

/** Header buttons of a record's own page: clear on white (owner, 2026-11-28). Edit is the main one; delete is red. */
const actionBtn = 'motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3.5 rounded-control border text-xs cursor-pointer';
export const detailsPrimaryBtn = cn(
  actionBtn,
  'bg-[var(--c-brand)] border-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] hover:border-[var(--c-brand)]',
);
export const detailsSecondaryBtn = cn(actionBtn, 'bg-[var(--c-brand-soft)] border-[var(--c-brand)]/40 text-[var(--c-brand)] hover:bg-[var(--c-brand-soft)]');
export const detailsDangerBtn = cn(actionBtn, 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100');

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
  useSectionTitle(title);
  return (
    <Card
      iconNode={media}
      title={
        <span className="flex items-center gap-1.5">
          <span className={cn('text-base sm:text-lg', titleMono && 'font-mono')} dir={titleMono ? 'ltr' : undefined}>
            {title}
          </span>
          {copyLabel && (
            <button
              type="button"
              onClick={() => copy(title, 'details-title')}
              title={copyLabel}
              aria-label={copyLabel}
              className="motion-micro p-1.5 rounded-icon text-[var(--c-text-2)] cursor-pointer"
            >
              {isCopied('details-title') ? <Check className="w-3.5 h-3.5 text-[var(--c-brand)]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          )}
        </span>
      }
      description={subtitle}
      aside={actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    >
      {children}
    </Card>
  );
}
