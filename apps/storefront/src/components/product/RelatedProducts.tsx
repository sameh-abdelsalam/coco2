import { thumb } from '../../coco/images';
import React, { useEffect, useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SectionBackgroundTitle } from '../SectionBackgroundTitle';
import { CardLink } from '../CardLink';
import { CardBadge } from '../CardBadge';
import type { WebsiteProduct } from '../../services/productService';

interface RelatedProductsProps {
  products: WebsiteProduct[];
  brandName: string;
  onSelectProduct: (id: string) => void;
}

/** "منتجات قد تعجبك": an endless carousel when there are 5 products or more. */
export const RelatedProducts: React.FC<RelatedProductsProps> = ({ products, brandName, onSelectProduct }) => {
  const carouselRef = useRef<HTMLDivElement>(null);
  const looping = products.length >= 5;

  const displayProducts = useMemo(
    () => (looping ? [1, 2, 3].flatMap((set) => products.map((item) => ({ ...item, _loopSet: set }))) : products.map((item) => ({ ...item, _loopSet: 1 }))),
    [products, looping],
  );

  useEffect(() => {
    const container = carouselRef.current;
    if (!container) return;
    if (looping) {
      const firstCard = container.querySelector<HTMLElement>(':scope > div');
      if (firstCard) {
        const gap = window.innerWidth >= 640 ? 16 : 12;
        // Start at the middle copy, so scrolling in either direction can loop seamlessly.
        container.scrollTo({ left: -((firstCard.offsetWidth + gap) * products.length), behavior: 'instant' });
      }
    } else {
      container.scrollTo({ left: 0, behavior: 'instant' });
    }
  }, [products, looping]);

  const scroll = (direction: 'prev' | 'next') => {
    const container = carouselRef.current;
    if (!container || products.length === 0) return;
    const firstCard = container.querySelector<HTMLElement>(':scope > div');
    const gap = window.innerWidth >= 640 ? 16 : 12;
    const step = firstCard ? firstCard.offsetWidth + gap : container.clientWidth;

    if (looping) {
      // Instant: under scroll-smooth a plain jump would be animated, then dropped by the step below.
      const setWidth = step * products.length;
      const current = Math.abs(container.scrollLeft);
      if (current >= setWidth * 2 - step) container.scrollTo({ left: -(current - setWidth), behavior: 'instant' });
      else if (current <= step) container.scrollTo({ left: -(current + setWidth), behavior: 'instant' });
    }
    container.scrollBy({ left: direction === 'next' ? -step : step, behavior: 'smooth' });
  };

  if (products.length === 0) return null;

  return (
    <div className="relative w-full mt-8 sm:mt-12">
      <SectionBackgroundTitle title="قد يعجبك أيضًا" subtitle="تشكيلة منتجات قد تعجبك" />
      <div className="relative z-10 w-full rounded-2xl sm:rounded-3xl bg-black/30 backdrop-blur-md border border-white/[0.06] p-4 sm:p-6 shadow-xl overflow-visible">
        <div className="flex items-center justify-between mb-5 pb-3 border-b border-white/[0.08]">
          <div>
            <span className="text-[#d8f946] text-xs font-semibold tracking-wider">اكتشف التشكيلة{brandName ? ` • ${brandName}` : ''}</span>
            <h3 className="text-xl sm:text-2xl font-extrabold text-white mt-0.5">منتجات قد تعجبك</h3>
          </div>
        </div>

        <div className="relative group/carousel">
          <button
            type="button"
            onClick={() => scroll('prev')}
            title="السابق"
            className="absolute right-0.5 sm:-right-4 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#18181a]/95 backdrop-blur-md border border-[#d8f946]/40 hover:border-[#d8f946] hover:bg-[#d8f946] text-white hover:text-black flex items-center justify-center transition-all cursor-pointer shadow-xl shadow-black/80 active:scale-95"
          >
            <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
          <button
            type="button"
            onClick={() => scroll('next')}
            title="التالي"
            className="absolute left-0.5 sm:-left-4 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#18181a]/95 backdrop-blur-md border border-[#d8f946]/40 hover:border-[#d8f946] hover:bg-[#d8f946] text-white hover:text-black flex items-center justify-center transition-all cursor-pointer shadow-xl shadow-black/80 active:scale-95"
          >
            <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>

          <div ref={carouselRef} className="flex items-stretch gap-3 sm:gap-4 overflow-x-auto scroll-smooth scrollbar-none py-3 px-10 sm:px-3 snap-x snap-mandatory">
            {displayProducts.map((rel, idx) => (
              <div
                key={`${rel.id}-loop-${rel._loopSet}-${idx}`}
                // The loop draws the list three times; only the middle copy is read by screen readers and
                // counted, so a product never shows as repeated (third live review, G-12).
                aria-hidden={looping && rel._loopSet !== 2 ? true : undefined}
                onClick={() => onSelectProduct(rel.id)}
                className="shrink-0 w-full sm:w-[calc((100%-3.5rem)/3)] lg:w-[calc((100%-4.5rem)/4)] snap-center sm:snap-start snap-always group relative flex flex-col rounded-3xl bg-white/[0.02] border border-white/[0.08] hover:border-[#d8f946]/50 p-3.5 transition-all duration-300 hover:-translate-y-1 cursor-pointer shadow-lg"
              >
                <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[#101012]">
                  {rel.images[0] && (
                    <img
                      src={thumb(rel.images[0])}
                      loading="lazy"
                      decoding="async"
                      alt={rel.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain p-2 transition-transform duration-500 group-hover:scale-105"
                    />
                  )}
                  <CardBadge product={rel} className="top-2 right-2" />
                </div>
                <div className="flex flex-col pt-2.5 sm:pt-3.5 pb-0.5">
                  <span className="text-[10px] sm:text-[11px] text-neutral-400 truncate">{rel.category}</span>
                  <h4 className="text-xs sm:text-sm font-semibold text-white tracking-tight mt-0.5 group-hover:text-[#d8f946] transition-colors truncate">
                    <CardLink to={`/product/${encodeURIComponent(rel.id)}`} onOpen={() => onSelectProduct(rel.id)} copy={looping && rel._loopSet !== 2}>
                      {rel.title}
                    </CardLink>
                  </h4>
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/5">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-xs sm:text-sm font-bold text-[#d8f946]">{rel.price}</span>
                      {rel.oldPrice && <span className="text-[10px] sm:text-xs text-neutral-500 line-through">{rel.oldPrice}</span>}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
