import React, { useState, useEffect } from 'react';
import { ArrowUpRight, Layers } from 'lucide-react';
import { getLiveWebsiteCategories, WebsiteCategory } from '../services/categoryService';

export interface CategoryData {
  id: string;
  name: string;
  tag: string;
  itemsCount: string;
  image: string;
  description: string;
}

export function getAllCategoriesData(): CategoryData[] {
  return getLiveWebsiteCategories();
}

interface CategoriesPageProps {
  onBack: () => void;
  onSelectCategory: (categoryId: string) => void;
}

import { forceScrollToTop } from '../utils/useSmoothScroll';

export const CategoriesPage: React.FC<CategoriesPageProps> = ({ onBack, onSelectCategory }) => {
  const [categories, setCategories] = useState<CategoryData[]>(() => getLiveWebsiteCategories());

  // Instant scroll to top on mount and update live categories
  useEffect(() => {
    forceScrollToTop();
    const handleStorageUpdate = () => {
      setCategories(getLiveWebsiteCategories());
    };
    window.addEventListener('storage', handleStorageUpdate);
    return () => window.removeEventListener('storage', handleStorageUpdate);
  }, []);

  return (
    <div dir="rtl" className="relative overflow-hidden w-full min-h-screen pt-32 sm:pt-36 pb-20 px-4 sm:px-6 lg:px-8 w-[min(100%-2rem,1440px)] mx-auto text-white">
      {/* Ambient Transparent Section Watermark behind blur */}
      <div 
        aria-hidden="true" 
        className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[90px] sm:text-[160px] md:text-[220px] lg:text-[270px] font-extrabold tracking-[0.14em] text-white/[0.022] uppercase"
      >
        CATEGORIES
      </div>
      
      {/* Top Header Row */}
      <div className="pb-6 border-b border-white/[0.08] mb-8">
        <h1 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight flex items-center gap-3">
          <Layers className="w-8 h-8 sm:w-10 sm:h-10 text-[#d8f946]" />
          <span>جميع الفئات والأقسام</span>
        </h1>
      </div>

      {/* Grid of All Categories or Empty State */}
      {categories.length === 0 ? (
        <div className="py-16 text-center bg-[#171719] rounded-3xl border border-white/5 my-6 p-8 text-neutral-400">
          <Layers className="w-12 h-12 text-neutral-500 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-neutral-200">لا توجد تصنيفات متاحة حالياً</h2>
          <p className="text-xs text-neutral-400 mt-1">جميع الفئات والأقسام في المتجر مفعلة ومربوطة بالنظام مباشرة</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {categories.map((cat) => (
          <div
            key={cat.id}
            onClick={() => onSelectCategory(cat.id)}
            className="group relative rounded-3xl bg-[#171719] border border-white/[0.08] hover:border-[#d8f946]/50 p-5 transition-all duration-300 hover:-translate-y-1.5 cursor-pointer shadow-xl flex flex-col justify-between overflow-hidden"
          >
            {/* Ambient Image Banner */}
            <div className="relative w-full aspect-[16/10] rounded-2xl overflow-hidden bg-[#101012] mb-4">
              <img
                src={cat.image}
                alt={cat.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain p-2 transition-transform duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
              <span className="absolute top-3 right-3 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-[#d8f946] text-xs font-bold border border-white/10">
                {cat.itemsCount}
              </span>
            </div>

            {/* Category Info */}
            <div className="flex flex-col gap-2">
              <span className="text-xs text-neutral-400 font-semibold">{cat.tag}</span>
              <h2 className="text-xl font-bold text-white group-hover:text-[#d8f946] transition-colors">
                {cat.name}
              </h2>
              <p className="text-xs text-neutral-300 leading-relaxed">
                {cat.description}
              </p>
            </div>

            {/* Action Row */}
            <div className="flex items-center justify-between mt-5 pt-3 border-t border-white/5">
              <span className="text-xs font-bold text-[#d8f946]">استعرض منتجات الفئة</span>
              <div className="w-8 h-8 rounded-full bg-white/10 group-hover:bg-[#d8f946] group-hover:text-black text-white flex items-center justify-center transition-colors">
                <ArrowUpRight className="w-4 h-4 rtl:rotate-[-90deg]" />
              </div>
            </div>
          </div>
        ))}
      </div>
      )}

    </div>
  );
};
