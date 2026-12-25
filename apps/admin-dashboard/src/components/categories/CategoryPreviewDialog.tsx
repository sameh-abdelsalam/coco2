import { countWords } from '@/lib/count-words';
import React from 'react';
import { X } from 'lucide-react';
import { cn } from 'cn';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import type { Category } from '@/lib/categories-store';
import { Thumb } from './CategoryRow';
import { statusOf } from './categories-list-config';

type Props = {
  /** The category to show, or null when closed (the last one stays shown while it fades out). */
  category: Category | null;
  productsCount: (c: Category) => number;
  onClose: () => void;
};

/** Category preview: products count, status and description. */
export const CategoryPreviewDialog: React.FC<Props> = ({ category, productsCount, onClose }) => {
  const presence = usePresence(category);
  if (!presence.mounted) return null;
  const shown = presence.value;
  return (
    <ModalOverlay onClose={onClose}>
      <div data-state={presence.state} onClick={onClose} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="view-category-title"
          data-state={presence.state}
          onClick={(e) => e.stopPropagation()}
          className="motion-dialog bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-2xl max-w-lg w-full overflow-hidden"
        >
          <div className="p-5 border-b border-[var(--c-line)] flex items-center justify-between bg-[var(--c-brand-soft)]">
            <div className="flex items-center gap-3">
              <Thumb src={shown.image} alt={shown.name} />
              <div>
                <h3 id="view-category-title" className="text-base font-bold text-[var(--c-text)]">
                  {shown.name}
                </h3>
                <span className="text-xs text-[var(--c-text-2)] font-mono" dir="ltr">
                  /{shown.slug}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-icon bg-[var(--c-surface)] hover:bg-[var(--c-brand-soft)] border border-[var(--c-line-strong)] flex items-center justify-center text-[var(--c-text)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 rounded-container bg-[var(--c-brand-soft)] border border-[var(--c-line)] text-center">
              <div>
                <span className="text-[var(--c-text-2)] block">المنتجات</span>
                <span className="font-bold text-[var(--c-text)] block mt-0.5">{countWords(productsCount(shown), 'product')}</span>
              </div>
              <div>
                <span className="text-[var(--c-text-2)] block">الحالة</span>
                <span className={cn('font-bold block mt-0.5', statusOf(shown.status).color)}>{statusOf(shown.status).label}</span>
              </div>
            </div>
            {shown.description && <p className="text-[var(--c-text)] leading-relaxed">{shown.description}</p>}
          </div>
          <div className="p-4 border-t border-[var(--c-line)] bg-[var(--c-brand-soft)] flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-[var(--c-surface)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] border border-[var(--c-line-strong)] font-bold rounded-control cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </ModalOverlay>
  );
};
