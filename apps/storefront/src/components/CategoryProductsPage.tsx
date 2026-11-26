import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  Filter,
  Search,
  Star,
  ShoppingBag,
  Eye,
  SlidersHorizontal,
  RotateCcw,
} from 'lucide-react';
import { PRODUCTS_DATABASE, Product } from '../data/products';
import { getLiveWebsiteCategories, getWebsiteCategoryById } from '../services/categoryService';
import { getLiveWebsiteProducts, WebsiteProduct } from '../services/productService';
import { addProductToCart } from '../services/cartService';
import { useToast } from '../context/ToastContext';

import { forceScrollToTop } from '../utils/useSmoothScroll';

interface CategoryProductsPageProps {
  categoryId: string;
  onBackToCategories: () => void;
  onSelectProduct: (productId: string) => void;
  onOpenWallet?: () => void;
}

export const CategoryProductsPage: React.FC<CategoryProductsPageProps> = ({
  categoryId,
  onBackToCategories,
  onSelectProduct,
  onOpenWallet,
}) => {
  const { showToast } = useToast();
  const [, setTick] = useState(0);
  // Scroll to top instantly whenever categoryId changes & listen to live data updates
  useEffect(() => {
    forceScrollToTop();
    const handleStorageUpdate = () => {
      setTick((t) => t + 1);
    };
    window.addEventListener('storage', handleStorageUpdate);
    return () => window.removeEventListener('storage', handleStorageUpdate);
  }, [categoryId]);

  const categoriesList = getLiveWebsiteCategories();
  const categoryInfo = categoriesList.find(
    (c) => c.id === categoryId || (c.slug && c.slug.toLowerCase() === categoryId.toLowerCase())
  );

  // Filters State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPriceRange, setSelectedPriceRange] = useState<'all' | 'under1000' | '1000to2000' | 'above2000'>('all');
  const [selectedSize, setSelectedSize] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'priceLow' | 'priceHigh' | 'rating'>('newest');

  // If category does not exist in system or is inactive, render explicit Not Found State
  if (!categoryInfo) {
    return (
      <div dir="rtl" className="w-full min-h-screen pt-32 sm:pt-36 pb-20 px-4 sm:px-6 lg:px-8 w-[min(100%-2rem,1440px)] mx-auto text-white">
        <div className="py-20 text-center flex flex-col items-center gap-4 bg-[#171719] rounded-3xl border border-white/10 p-8 shadow-xl">
          <Filter className="w-16 h-16 text-neutral-500" />
          <h1 className="text-2xl font-bold text-white">التصنيف غير موجود أو غير متاح حالياً</h1>
          <p className="text-sm text-neutral-400 max-w-md">
            التصنيف المطلوب غير موجود في لوحة التحكم أو تم تعطيل تفعيله.
          </p>
          <button
            onClick={onBackToCategories}
            className="mt-4 px-6 py-2.5 rounded-full bg-[#d8f946] text-black font-extrabold text-xs sm:text-sm hover:bg-[#c2e438] transition-colors cursor-pointer"
          >
            العودة إلى كافة الفئات والأقسام
          </button>
        </div>
      </div>
    );
  }

  // Live Products for this category ONLY
  const allLiveProducts = getLiveWebsiteProducts();
  const matchedLiveProducts = allLiveProducts.filter((p) => {
    if (!p) return false;
    const catIds = Array.isArray((p as any).categoryIds) ? (p as any).categoryIds : [];
    const rawCatIds = Array.isArray((p as any).rawSystemProduct?.categoryIds) ? (p as any).rawSystemProduct.categoryIds : [];
    const allCatIds = [...catIds, ...rawCatIds];
    const matchId = allCatIds.includes(categoryInfo.id) || (categoryInfo.slug && allCatIds.includes(categoryInfo.slug));
    const matchName = p.category && (p.category === categoryInfo.name || categoryInfo.name.includes(p.category) || p.category.includes(categoryInfo.name));
    return matchId || matchName;
  });

  const categoryProductsList: Product[] = matchedLiveProducts;

  const parsePrice = (priceStr: string) => {
    if (!priceStr || typeof priceStr !== 'string') return 0;
    return parseInt(priceStr.replace(/[^0-9]/g, ''), 10) || 0;
  };

  // Filter & Sort Logic
  const filteredProducts = categoryProductsList
    .filter((prod) => {
      if (!prod) return false;

      // 1. Search Query Filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const safeTitle = (prod.title || '').toLowerCase();
        const safeDesc = (prod.shortDescription || prod.fullDescription || '').toLowerCase();
        const matchesTitle = safeTitle.includes(query);
        const matchesDesc = safeDesc.includes(query);
        if (!matchesTitle && !matchesDesc) return false;
      }

      // 2. Price Range Filter
      const numericPrice = parsePrice(prod.price);
      if (selectedPriceRange === 'under1000' && numericPrice >= 1000) return false;
      if (selectedPriceRange === '1000to2000' && (numericPrice < 1000 || numericPrice > 2000)) return false;
      if (selectedPriceRange === 'above2000' && numericPrice <= 2000) return false;

      // 3. Size Filter
      if (selectedSize !== 'all') {
        if (!prod.sizes || !Array.isArray(prod.sizes) || !prod.sizes.includes(selectedSize)) return false;
      }

      return true;
    })
    .sort((a, b) => {
      if (!a || !b) return 0;
      if (sortBy === 'priceLow') {
        return parsePrice(a.price) - parsePrice(b.price);
      }
      if (sortBy === 'priceHigh') {
        return parsePrice(b.price) - parsePrice(a.price);
      }
      if (sortBy === 'rating') {
        return (b.rating || 0) - (a.rating || 0);
      }
      return 0;
    });

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedPriceRange('all');
    setSelectedSize('all');
    setSortBy('newest');
  };

  return (
    <div dir="rtl" className="relative overflow-hidden w-full min-h-screen pt-32 sm:pt-36 pb-20 px-4 sm:px-6 lg:px-8 w-[min(100%-2rem,1440px)] mx-auto text-white">
      {/* Ambient Transparent Section Watermark behind blur */}
      <div 
        aria-hidden="true" 
        className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[80px] sm:text-[150px] md:text-[200px] lg:text-[250px] font-extrabold tracking-[0.14em] text-white/[0.022] uppercase"
      >
        {(categoryInfo.slug ? categoryInfo.slug.replace(/-/g, ' ') : categoryInfo.tag || 'PRODUCTS').toUpperCase()}
      </div>
      
      {/* Top Navigation & Back Button */}
      <div className="mb-4">
        <button
          onClick={onBackToCategories}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/10 transition-colors cursor-pointer"
        >
          <ArrowRight className="w-4 h-4 text-[#d8f946] rtl:rotate-180" />
          <span>العودة لكافة الأقسام والفئات</span>
        </button>
      </div>

      {/* Top Banner & Header */}
      <div className="relative rounded-3xl bg-[#171719] border border-white/[0.08] p-5 sm:p-10 mb-6 sm:mb-8 overflow-hidden">
        <div className="absolute inset-0 opacity-20 pointer-events-none">
          <img
            src={categoryInfo.image}
            alt={categoryInfo.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover blur-sm"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#171719] via-[#171719]/90 to-transparent" />
        </div>

        <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-4 sm:gap-6">
          <div className="max-w-2xl">
            <span className="text-[#d8f946] text-xs font-semibold tracking-wider block">
              فئة • {categoryInfo.tag}
            </span>
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-white tracking-tight mt-1">
              {categoryInfo.name}
            </h1>
            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed mt-2">
              {categoryInfo.description}
            </p>
          </div>

          <div className="px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-xl bg-black/60 backdrop-blur-md border border-white/10 text-xs font-bold text-[#d8f946] shrink-0 w-fit">
            عرض {filteredProducts.length} قطعة من التشكيلة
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
              placeholder="ابحث في منتجات هذه الفئة..."
              className="w-full pr-9 pl-3 py-2 rounded-xl bg-[#121214] border border-white/10 text-white text-xs sm:text-sm placeholder:text-neutral-500 focus:outline-none focus:border-[#d8f946]"
            />
          </div>
        </div>

        {/* Row 2: Price, Size, Sort Filters & Reset */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-white/5 text-xs">
          
          {/* Filter by Price Range */}
          <div>
            <label className="text-neutral-400 mb-1 block font-medium">حسب نطاق السعر:</label>
            <select
              value={selectedPriceRange}
              onChange={(e) => setSelectedPriceRange(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl bg-[#121214] border border-white/10 text-white focus:outline-none focus:border-[#d8f946] cursor-pointer"
            >
              <option value="all">جميع الأسعار</option>
              <option value="under1000">أقل من 1,000 ج.م</option>
              <option value="1000to2000">1,000 - 2,000 ج.م</option>
              <option value="above2000">أكثر من 2,000 ج.م</option>
            </select>
          </div>

          {/* Filter by Size */}
          <div>
            <label className="text-neutral-400 mb-1 block font-medium">حسب المقاس:</label>
            <select
              value={selectedSize}
              onChange={(e) => setSelectedSize(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#121214] border border-white/10 text-white focus:outline-none focus:border-[#d8f946] cursor-pointer"
            >
              <option value="all">جميع المقاسات</option>
              <option value="S">Small (S)</option>
              <option value="M">Medium (M)</option>
              <option value="L">Large (L)</option>
              <option value="XL">X-Large (XL)</option>
              <option value="2XL">2X-Large (2XL)</option>
            </select>
          </div>

          {/* Sort By */}
          <div>
            <label className="text-neutral-400 mb-1 block font-medium">ترتيب حسب:</label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl bg-[#121214] border border-white/10 text-white focus:outline-none focus:border-[#d8f946] cursor-pointer"
            >
              <option value="newest">الأحدث وصولاً</option>
              <option value="priceLow">السعر: من الأقل للأعلى</option>
              <option value="priceHigh">السعر: من الأعلى للأقل</option>
              <option value="rating">الأعلى تقييماً</option>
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
          <p className="text-xs text-neutral-400">جرب البحث بكلمات أخرى أو تغيير خيارات التصفية السعرية والمقاس</p>
          <button
            onClick={resetFilters}
            className="mt-2 px-5 py-2 rounded-full bg-[#d8f946] text-black font-bold text-xs hover:bg-[#c2e438] transition-colors cursor-pointer"
          >
            إعادة التصفية
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {filteredProducts.map((product, idx) => (
            <div
              key={`${product.id}-${idx}`}
              onClick={() => onSelectProduct(product.id)}
              className="group relative flex flex-col rounded-3xl bg-[#171719] border border-white/[0.08] hover:border-[#d8f946]/50 p-3.5 transition-all duration-300 hover:-translate-y-1 cursor-pointer shadow-lg"
            >
              {/* Image Container */}
              <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[#101012]">
                <img
                  src={product.images[0]}
                  alt={product.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain p-1.5 transition-transform duration-500 group-hover:scale-105"
                />
                {product.discount && (
                  <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-lg bg-red-500/20 text-red-400 text-[10px] font-bold border border-red-500/30">
                    خصم {product.discount}
                  </span>
                )}
              </div>

              {/* Product Info */}
              <div className="flex flex-col pt-3 pb-1">
                <span className="text-[11px] text-neutral-400">
                  {product.category}
                </span>

                <h3 className="text-xs sm:text-sm font-semibold text-white tracking-tight mt-0.5 group-hover:text-[#d8f946] transition-colors truncate">
                  {product.title}
                </h3>

                {/* Price Row */}
                <div className="flex items-baseline gap-1.5 mt-2 pt-2 border-t border-white/5">
                  <span className="text-xs sm:text-sm font-bold text-[#d8f946]">
                    {product.price}
                  </span>
                  {product.oldPrice && (
                    <span className="text-[10px] sm:text-xs text-neutral-500 line-through">
                      {product.oldPrice}
                    </span>
                  )}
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
                      const res = addProductToCart(product, product.sizes?.[0] || '', product.colors?.[0]?.name || '', 1);
                      if (res.success) {
                        showToast('تم إضافة المنتج للسلة بنجاح', 'success');
                      } else {
                        showToast(res.message || 'عفواً، المنتج غير متوفر بالمخزن', 'warning');
                      }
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

    </div>
  );
};

