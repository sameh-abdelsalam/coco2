import { thumb } from '../coco/images';
import React, { useState, useEffect } from 'react';
import { ArrowRight, Filter, Search, ShoppingBag, Eye, SlidersHorizontal, RotateCcw } from 'lucide-react';
import { getWebsiteCategoryById, productsOfCategory } from '../services/categoryService';
import { useQuickAdd } from './useQuickAdd';
import { CardLink } from './CardLink';
import { CardBadge } from './CardBadge';

import { forceScrollToTop } from '../utils/useSmoothScroll';
import { countProducts } from '../utils/count-products';
import { searchText } from '../utils/search-text';

interface CategoryProductsPageProps {
  categoryId: string;
  onBackToCategories: () => void;
  onSelectProduct: (productId: string) => void;
}

type PriceRange = 'all' | 'under1000' | '1000to2000' | 'above2000';
/** Cards drawn at once: a store may hold thousands of products. */
const PAGE = 48;
type SortOption = 'newest' | 'priceLow' | 'priceHigh';

export const CategoryProductsPage: React.FC<CategoryProductsPageProps> = ({ categoryId, onBackToCategories, onSelectProduct }) => {
  const quickAdd = useQuickAdd(onSelectProduct);
  useEffect(() => {
    forceScrollToTop();
  }, [categoryId]);

  const categoryInfo = getWebsiteCategoryById(categoryId);

  // Filters State
  // The store search opens this page with ?q= (all products, or one category).
  const [searchQuery, setSearchQuery] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '');
  const [selectedPriceRange, setSelectedPriceRange] = useState<PriceRange>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [searchQuery, selectedPriceRange, sortBy]);

  // If category does not exist in system or is inactive, render explicit Not Found State
  if (!categoryInfo) {
    return (
      <div dir="rtl" className="w-full min-h-screen pt-32 sm:pt-36 pb-20 px-4 sm:px-6 lg:px-8 w-[min(100%-2rem,1440px)] mx-auto text-white">
        <div className="py-20 text-center flex flex-col items-center gap-4 bg-[#171719] rounded-3xl border border-white/10 p-8 shadow-xl">
          <Filter className="w-16 h-16 text-neutral-500" />
          <h1 className="text-2xl font-bold text-white">التصنيف غير موجود أو غير متاح حالياً</h1>
          <p className="text-sm text-neutral-400 max-w-md">قد يكون القسم أُغلق أو تغيّر رابطه. تصفح بقية الأقسام والمنتجات.</p>
          <button
            onClick={onBackToCategories}
            className="mt-4 px-6 py-2.5 rounded-xl bg-[#d8f946] text-black font-extrabold text-xs sm:text-sm hover:bg-[#c2e438] transition-colors cursor-pointer"
          >
            العودة إلى كافة الفئات والأقسام
          </button>
        </div>
      </div>
    );
  }

  // Live Products for this category ONLY
  // Filter & Sort Logic
  const filteredProducts = productsOfCategory(categoryInfo)
    .filter((prod) => {
      // 1. Search Query Filter
      if (searchQuery.trim()) {
        const query = searchText(searchQuery);
        const haystack = searchText(`${prod.title} ${prod.category} ${prod.shortDescription || ''} ${prod.fullDescription || ''}`);
        if (!query.split(/\s+/).every((word) => haystack.includes(word))) return false;
      }

      // 2. Price Range Filter
      const numericPrice = prod.priceValue;
      if (selectedPriceRange === 'under1000' && numericPrice >= 1000) return false;
      if (selectedPriceRange === '1000to2000' && (numericPrice < 1000 || numericPrice > 2000)) return false;
      if (selectedPriceRange === 'above2000' && numericPrice <= 2000) return false;

      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'priceLow') return a.priceValue - b.priceValue;
      if (sortBy === 'priceHigh') return b.priceValue - a.priceValue;
      return 0;
    });

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedPriceRange('all');
    setSortBy('newest');
  };

  return (
    <div dir="rtl" className="relative overflow-hidden w-full min-h-screen pt-32 sm:pt-36 pb-20 px-4 sm:px-6 lg:px-8 w-[min(100%-2rem,1440px)] mx-auto text-white">
      {/* Ambient Transparent Section Watermark behind blur */}
      <div
        aria-hidden="true"
        className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[80px] sm:text-[150px] md:text-[200px] lg:text-[250px] font-extrabold tracking-[0.14em] text-white/[0.022] uppercase"
      >
        {categoryInfo.name}
      </div>

      {/* Top Navigation & Back Button */}
      <div className="mb-4">
        <button
          onClick={onBackToCategories}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/10 transition-colors cursor-pointer"
        >
          <ArrowRight className="w-4 h-4 text-[#d8f946]" />
          <span>العودة لكافة الأقسام والفئات</span>
        </button>
      </div>

      {/* Top Banner & Header */}
      <div className="relative rounded-3xl bg-[#171719] border border-white/[0.08] p-5 sm:p-10 mb-6 sm:mb-8 overflow-hidden">
        <div className="absolute inset-0 opacity-20 pointer-events-none">
          <img src={categoryInfo.image || undefined} alt={categoryInfo.name} referrerPolicy="no-referrer" className="w-full h-full object-cover blur-sm" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#171719] via-[#171719]/90 to-transparent" />
        </div>

        <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-4 sm:gap-6">
          <div className="max-w-2xl">
            <span className="text-[#d8f946] text-xs font-semibold tracking-wider block">فئة • {categoryInfo.tag}</span>
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-white tracking-tight mt-1">{categoryInfo.name}</h1>
            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed mt-2">{categoryInfo.description}</p>
          </div>

          <div className="px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-xl bg-black/60 backdrop-blur-md border border-white/10 text-xs font-bold text-[#d8f946] shrink-0 w-fit">
            {countProducts(filteredProducts.length)}
          </div>
        </div>
      </div>

      {/* Interactive Filters Toolbar */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#171719] border border-white/[0.08] mb-6 sm:mb-8 space-y-4 shadow-lg">
        {/* Row 1: Search & Filter Title */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-white">
            <Filter className="w-4 h-4 text-[#d8f946]" />
            <span>تصفية وفلاتر المنتجات:</span>
          </div>

          {/* Search Box */}
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="ابحث في منتجات هذه الفئة"
              placeholder="ابحث في منتجات هذه الفئة..."
              className="w-full pr-9 pl-3 py-2 rounded-xl bg-[#121214] border border-white/10 text-white text-xs sm:text-sm placeholder:text-neutral-500 focus:outline-none focus:border-[#d8f946]"
            />
          </div>
        </div>

        {/* Row 2: Price, Sort Filters & Reset */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/5 text-xs">
          {/* Filter by Price Range */}
          <div>
            <label htmlFor="category-price-filter" className="text-neutral-400 mb-1 block font-medium">
              حسب نطاق السعر:
            </label>
            <select
              id="category-price-filter"
              value={selectedPriceRange}
              onChange={(e) => setSelectedPriceRange(e.target.value as PriceRange)}
              className="w-full px-3 py-2 rounded-xl bg-[#121214] border border-white/10 text-white focus:outline-none focus:border-[#d8f946] cursor-pointer"
            >
              <option value="all">جميع الأسعار</option>
              <option value="under1000">أقل من 1,000 ج.م</option>
              <option value="1000to2000">1,000 - 2,000 ج.م</option>
              <option value="above2000">أكثر من 2,000 ج.م</option>
            </select>
          </div>

          {/* Sort By */}
          <div>
            <label htmlFor="category-sort" className="text-neutral-400 mb-1 block font-medium">
              ترتيب حسب:
            </label>
            <select
              id="category-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="w-full px-3 py-2 rounded-xl bg-[#121214] border border-white/10 text-white focus:outline-none focus:border-[#d8f946] cursor-pointer"
            >
              <option value="newest">الأحدث وصولاً</option>
              <option value="priceLow">السعر: من الأقل للأعلى</option>
              <option value="priceHigh">السعر: من الأعلى للأقل</option>
            </select>
          </div>

          {/* Reset Filters Button */}
          <div className="flex items-end">
            <button
              onClick={resetFilters}
              className="w-full py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white border border-white/10 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إعادة ضبط الفلاتر</span>
            </button>
          </div>
        </div>
      </div>

      {/* Product Grid */}
      {filteredProducts.length === 0 ? (
        <div className="py-16 text-center flex flex-col items-center gap-3 bg-[#171719] rounded-3xl border border-white/5 p-6">
          <SlidersHorizontal className="w-12 h-12 text-neutral-500" />
          <h3 className="text-lg font-bold text-white">لم يتم العثور على منتجات مطابقة للفلاتر</h3>
          <p className="text-xs text-neutral-400">جرب البحث بكلمات أخرى أو تغيير خيارات التصفية السعرية</p>
          <button onClick={resetFilters} className="mt-2 px-5 py-2 rounded-xl bg-[#d8f946] text-black font-bold text-xs hover:bg-[#c2e438] transition-colors cursor-pointer">
            إعادة التصفية
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {filteredProducts.slice(0, shown).map((product) => (
            <div
              key={product.id}
              onClick={() => onSelectProduct(product.id)}
              className="group relative flex flex-col rounded-3xl bg-[#171719] border border-white/[0.08] hover:border-[#d8f946]/50 p-3.5 transition-all duration-300 hover:-translate-y-1 cursor-pointer shadow-lg"
            >
              {/* Image Container */}
              <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[#101012]">
                <img
                  src={thumb(product.images[0]) || undefined}
                  loading="lazy"
                  decoding="async"
                  alt={product.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain p-1.5 transition-transform duration-500 group-hover:scale-105"
                />
                <CardBadge product={product} className="top-2.5 right-2.5" />
              </div>

              {/* Product Info */}
              <div className="flex flex-col pt-3 pb-1">
                <span className="text-[11px] text-neutral-400">{product.category}</span>

                <h3 className="text-xs sm:text-sm font-semibold text-white tracking-tight mt-0.5 group-hover:text-[#d8f946] transition-colors truncate">
                  <CardLink to={`/product/${encodeURIComponent(product.id)}`} onOpen={() => onSelectProduct(product.id)}>
                    {product.title}
                  </CardLink>
                </h3>

                {/* Price Row */}
                <div className="flex items-baseline gap-1.5 mt-2 pt-2 border-t border-white/5">
                  <span className="text-xs sm:text-sm font-bold text-[#d8f946]">{product.price}</span>
                  {product.oldPrice && <span className="text-[10px] sm:text-xs text-neutral-500 line-through">{product.oldPrice}</span>}
                </div>

                {/* Action Buttons Row */}
                <div className="flex items-center gap-1.5 mt-2 pt-2 border-t border-white/5">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectProduct(product.id);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[10px] sm:text-xs font-semibold transition-colors cursor-pointer"
                    title="عرض التفاصيل والتوجه لصفحة المنتج"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#d8f946] shrink-0" />
                    <span>التفاصيل</span>
                  </button>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      quickAdd(product);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-xl bg-[#d8f946] hover:bg-[#c2e438] text-black text-[10px] sm:text-xs font-bold transition-colors cursor-pointer shadow-xs shrink-0"
                    title="إضافة للسلة"
                  >
                    <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                    <span>السلة</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {filteredProducts.length > shown && (
        <div className="flex justify-center mt-8">
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE)}
            className="min-h-12 px-8 rounded-xl bg-[#d8f946] text-black font-bold text-sm hover:bg-[#c2e438] transition-colors cursor-pointer"
          >
            عرض المزيد
          </button>
        </div>
      )}
    </div>
  );
};
