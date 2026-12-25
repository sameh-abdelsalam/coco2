import { thumb } from '../coco/images';
import React, { useState, useMemo } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { getLiveWebsiteCategories } from '../services/categoryService';
import { useStoreVersion } from '../coco/store-data';
import { getLiveStoreSettings } from '../services/settingsService';
import { CardLink } from './CardLink';

interface TrendingSectionProps {
  onSeeAll?: () => void;
  onSelectProduct?: (id: string) => void;
}

const TrendingSectionComponent: React.FC<TrendingSectionProps> = ({ onSeeAll, onSelectProduct }) => {
  const [selectedTag, setSelectedTag] = useState('الكل');
  useStoreVersion(); // the section is memoized: this shows the merchant's changes
  const categories = getLiveWebsiteCategories();
  const brandName = getLiveStoreSettings().brandName;

  const filteredCategories = useMemo(() => {
    return selectedTag === 'الكل' ? categories : categories.filter((c) => c.tag === selectedTag || c.name.includes(selectedTag));
  }, [selectedTag, categories]);

  return (
    <section id="trending" className="relative z-10 w-full py-5 sm:py-8 px-4 sm:px-6 lg:px-8 w-[min(100%-2rem,1440px)] mx-auto overflow-visible scroll-mt-24">
      {/* Ambient Transparent Section Watermark behind blur */}
      <div
        aria-hidden="true"
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[90px] sm:text-[150px] md:text-[200px] lg:text-[250px] font-extrabold tracking-[0.14em] text-white/[0.022] uppercase"
      >
        CATEGORIES
      </div>

      <div className="w-full flex flex-col relative z-10">
        {/* Clean Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-white/[0.08] mb-8">
          <div>
            <span className="text-[#d8f946] text-xs font-semibold tracking-wider">التشكيلات{brandName ? ` • ${brandName}` : ''}</span>
            <h2 className="text-[28px] sm:text-[36px] lg:text-[40px] font-bold text-white tracking-tight mt-1.5">الفئات والأقسام</h2>
          </div>
        </div>

        {/* Display ALL Categories Grid or Empty State */}
        {filteredCategories.length === 0 ? (
          <div className="py-12 text-center bg-[#171719] rounded-3xl border border-white/5 my-4 text-neutral-400">
            <p className="text-base font-semibold text-neutral-300">لا توجد أقسام متاحة حالياً</p>
            <p className="text-xs text-neutral-500 mt-1">عند إضافة الفئات والأقسام من لوحة تحكم النظام ستظهر هنا تلقائياً</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
            {filteredCategories.map((cat, idx) => (
              <div
                key={cat.id || idx}
                id={`category-card-${idx + 1}`}
                onClick={() => onSelectProduct?.(cat.id)}
                className="group relative w-full aspect-[3/4] rounded-2xl overflow-hidden border border-white/[0.08] bg-[#171719] hover:border-[#d8f946]/50 transition-all duration-300 cursor-pointer shadow-lg hover:-translate-y-1"
              >
                {/* Category Image */}
                <img
                  src={thumb(cat.image) || undefined}
                  alt={cat.name}
                  loading={idx < 4 ? 'eager' : 'lazy'}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain p-2 transition-transform duration-500 ease-out group-hover:scale-105"
                />

                {/* Smooth Gradient Overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />

                {/* Bottom Simple Info */}
                <div className="absolute bottom-0 inset-x-0 p-4 sm:p-5 z-10 flex items-end justify-between">
                  <div>
                    <span className="text-[11px] text-[#d8f946] font-medium block">{cat.itemsCount}</span>
                    <h3 className="text-base sm:text-lg font-bold text-white tracking-tight group-hover:text-[#d8f946] transition-colors leading-snug">
                      <CardLink to={`/category/${encodeURIComponent(cat.id)}`} onOpen={() => onSelectProduct?.(cat.id)}>
                        {cat.name}
                      </CardLink>
                    </h3>
                  </div>

                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 group-hover:bg-[#d8f946] group-hover:text-black text-white flex items-center justify-center transition-colors shrink-0">
                    <ArrowUpRight className="w-4 h-4 rtl:rotate-[-90deg]" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

export const TrendingSection = React.memo(TrendingSectionComponent);
