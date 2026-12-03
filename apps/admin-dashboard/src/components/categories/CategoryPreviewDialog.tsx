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
    <ModalOverlay>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-[#33A4FA]/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="view-category-title"
          data-state={presence.state}
          className="motion-dialog bg-white rounded-surface border border-[#DEE0ED] shadow-2xl max-w-lg w-full overflow-hidden"
        >
          <div className="p-5 border-b border-[#DEE0ED] flex items-center justify-between bg-[#F1F2F8]">
            <div className="flex items-center gap-3">
              <Thumb src={shown.image} alt={shown.name} />
              <div>
                <h3 id="view-category-title" className="text-base font-bold text-[#252943]">
                  {shown.name}
                </h3>
                <span className="text-xs text-[#252943] font-mono" dir="ltr">
                  /{shown.slug}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-icon bg-white hover:bg-[#F1F2F8] border border-[#33A4FA] flex items-center justify-center text-[#252943] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 rounded-container bg-[#F1F2F8] border border-[#DEE0ED] text-center">
              <div>
                <span className="text-[#252943] block">المنتجات</span>
                <span className="font-bold text-[#252943] block mt-0.5">{productsCount(shown)} منتج</span>
              </div>
              <div>
                <span className="text-[#252943] block">الحالة</span>
                <span className={cn('font-bold block mt-0.5', statusOf(shown.status).color)}>{statusOf(shown.status).label}</span>
              </div>
            </div>
            {shown.description && <p className="text-[#252943] leading-relaxed">{shown.description}</p>}
          </div>
          <div className="p-4 border-t border-[#DEE0ED] bg-[#F1F2F8] flex justify-end">
            <button onClick={onClose} className="px-4 py-2 bg-white text-[#252943] hover:bg-[#F1F2F8] border border-[#33A4FA] font-bold rounded-control cursor-pointer">
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </ModalOverlay>
  );
};
