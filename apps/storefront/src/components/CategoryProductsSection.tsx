import React, { useState, useEffect, useMemo } from 'react';
import { ShoppingBag, Eye, ArrowLeft, Layers } from 'lucide-react';
import { getLiveWebsiteCategories, WebsiteCategory } from '../services/categoryService';
import { getLiveWebsiteProducts, WebsiteProduct } from '../services/productService';
import { addProductToCart } from '../services/cartService';
import { useToast } from '../context/ToastContext';

interface CategoryProductsSectionProps {
  onSelectCategory: (categoryId: string) => void;
  onSelectProduct: (productId: string) => void;
}

const CategoryProductsSectionComponent: React.FC<CategoryProductsSectionProps> = ({
  onSelectCategory,
  onSelectProduct,
}) => {
  const { showToast } = useToast();
  const [categories, setCategories] = useState<WebsiteCategory[]>(() => getLiveWebsiteCategories());
  const [products, setProducts] = useState<WebsiteProduct[]>(() => getLiveWebsiteProducts());

  useEffect(() => {
    const handleStorage = () => {
      setCategories(getLiveWebsiteCategories());
      setProducts(getLiveWebsiteProducts());
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Filter categories and match their published products dynamically
  const categoriesWithProducts = useMemo(() => {
    return categories.map((cat) => {
      const matchingProducts = products.filter((p) => {
        const catIds = Array.isArray((p as any).categoryIds) ? (p as any).categoryIds : [];
        const rawCatIds = Array.isArray((p as any).rawSystemProduct?.categoryIds) ? (p as any).rawSystemProduct.categoryIds : [];
        const allCatIds = [...catIds, ...rawCatIds];
        return (
          allCatIds.includes(cat.id) ||
          allCatIds.includes(cat.slug) ||
          (p.category && (p.category === cat.name || cat.name.includes(p.category) || p.category.includes(cat.name)))
        );
      });
      return {
        category: cat,
        products: matchingProducts,
      };
    });
  }, [categories, products]);

  if (categories.length === 0) {
    return null;
  }

  return (
    <div id="categories" className="w-full flex flex-col gap-8 sm:gap-12 my-6">
      {categoriesWithProducts.map(({ category, products: catProducts }, catIdx) => {
        // Show up to 4 products in grid (NOT carousel)
        const displayProducts = catProducts.slice(0, 4);

        return (
          <section
            key={category.id}
            id={`category-section-${category.id}`}
            className="relative z-10 w-full py-6 sm:py-10 px-4 sm:px-6 lg:px-8 w-[min(100%-2rem,1440px)] mx-auto overflow-hidden scroll-mt-24 border-t border-white/5"
          >
            {/* Ambient Transparent Section Watermark behind blur */}
            <div 
              aria-hidden="true" 
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[80px] sm:text-[140px] md:text-[180px] lg:text-[230px] font-extrabold tracking-[0.14em] text-white/[0.022] uppercase"
            >
              {(category.slug ? category.slug.replace(/-/g, ' ') : category.tag || 'COLLECTION').toUpperCase()}
            </div>

            {/* Header for Category */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-white/[0.08] mb-6 sm:mb-8">
              <div>
                <span className="text-[#d8f946] text-xs font-semibold tracking-wider flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  <span>تشكيلة • {category.tag || 'EGY Order'}</span>
                </span>
                <h2 className="text-[26px] sm:text-[34px] lg:text-[38px] font-extrabold text-white tracking-tight mt-1">
                  {category.name}
                </h2>
                {category.description && (
                  <p className="text-xs text-neutral-400 mt-1 max-w-2xl line-clamp-1">
                    {category.description}
                  </p>
                )}
              </div>
            </div>

            {/* 4 Products Responsive Grid (OR Empty State if no products yet) */}
            {catProducts.length === 0 ? (
              <div className="py-10 px-6 rounded-3xl bg-[#171719] border border-white/[0.08] text-center text-neutral-400 my-4">
                <Layers className="w-10 h-10 text-neutral-500 mx-auto mb-2 opacity-50" />
                <p className="text-xs sm:text-sm font-semibold text-neutral-300">
                  لا توجد منتجات مضافة حالياً تحت فئة "{category.name}"
                </p>
                <p className="text-[11px] text-neutral-500 mt-1">
                  سيتم عرض المنتجات هنا فور ربطها بالفئة من لوحة التحكم.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-6">
                {displayProducts.map((product, pIdx) => (
                  <div
                    key={product.id}
                    onClick={() => onSelectProduct(product.id)}
                    className="group relative flex flex-col rounded-3xl bg-[#171719] border border-white/[0.08] hover:border-[#d8f946]/50 p-3 sm:p-3.5 transition-all duration-300 hover:-translate-y-1 cursor-pointer shadow-lg"
                  >
                    {/* Image Container */}
                    <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[#101012]">
                      <img
                        src={product.images[0]}
                        alt={product.title}
                        loading={catIdx < 2 || pIdx < 2 ? "eager" : "lazy"}
                        decoding="async"
                        {...({ fetchPriority: catIdx === 0 && pIdx < 4 ? "high" : "auto" } as any)}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain p-1.5 transition-transform duration-500 group-hover:scale-105"
                      />
                      {product.discount && (
                        <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-lg bg-red-500/20 text-red-400 text-[10px] font-bold border border-red-500/30">
                          خصم {product.discount}
                        </span>
                      )}
                    </div>

                    {/* Product Details */}
                    <div className="flex flex-col pt-3 pb-1">
                      <span className="text-[10px] sm:text-[11px] text-neutral-400 truncate">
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
                      <div className="flex items-center gap-1.5 mt-2.5 pt-2 border-t border-white/5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectProduct(product.id);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[10px] sm:text-xs font-semibold transition-colors cursor-pointer"
                          title="عرض التفاصيل"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#d8f946] shrink-0" />
                          <span>التفاصيل</span>
                        </button>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            const res = addProductToCart(
                              product,
                              product.sizes?.[0] || '',
                              product.colors?.[0]?.name || '',
                              1
                            );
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

            {/* Single Vibrant Green Bottom Button: "عرض كل [اسم الفئة]" */}
            <div className="flex justify-center mt-6 sm:mt-8">
              <button
                type="button"
                onClick={() => onSelectCategory(category.id)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-2xl bg-[#d8f946] hover:bg-[#c2e438] text-black text-xs sm:text-sm font-extrabold transition-all duration-300 cursor-pointer shadow-lg active:scale-95 group/btn"
              >
                <span>عرض كل {category.name}</span>
                <ArrowLeft className="w-4 h-4 rtl:rotate-180 group-hover/btn:-translate-x-1 transition-transform" />
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
};

export const CategoryProductsSection = React.memo(CategoryProductsSectionComponent);
