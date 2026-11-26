import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Heart, ShoppingBag, Eye, ArrowRight, ChevronRight, ChevronLeft } from 'lucide-react';
import { getLiveWebsiteProducts, getLiveWebsiteProductById, WebsiteProduct } from '../services/productService';
import { addProductToCart } from '../services/cartService';
import { useToast } from '../context/ToastContext';

interface ProductItem {
  id: string;
  rank: number;
  title: string;
  category: string;
  priceEgp: string;
  oldPrice?: string;
  discount?: string;
  image: string;
}

interface BestSellersSectionProps {
  onBuyItem?: (item: ProductItem) => void;
  onExploreMore?: () => void;
  onSelectProduct?: (id: string) => void;
}

const BestSellersSectionComponent: React.FC<BestSellersSectionProps> = ({
  onBuyItem,
  onExploreMore,
  onSelectProduct,
}) => {
  const { showToast } = useToast();
  const [timeframe, setTimeframe] = useState<'24h' | '7d' | 'all'>('7d');
  const [likedItems, setLikedItems] = useState<{ [id: string]: boolean }>({});
  const carouselRef = useRef<HTMLDivElement>(null);
  const [liveProducts, setLiveProducts] = useState<WebsiteProduct[]>(() => getLiveWebsiteProducts());

  useEffect(() => {
    const handleStorage = () => setLiveProducts(getLiveWebsiteProducts());
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const bestSellersList: ProductItem[] = useMemo(() => {
    return liveProducts.map((p, idx) => ({
      id: p.id,
      rank: idx + 1,
      title: p.title,
      category: p.category,
      priceEgp: p.price,
      oldPrice: p.oldPrice,
      discount: p.discount,
      image: p.images[0] || '/images/product_1.jpg',
    }));
  }, [liveProducts]);

  // Unique products array for best sellers section without fake duplication
  const carouselItems = bestSellersList;

  // Render unique products directly without duplication when product count is small (< 5)
  const displayItems = useMemo(() => {
    if (carouselItems.length === 0) return [];
    if (carouselItems.length < 5) {
      return carouselItems.map((item) => ({ ...item, _loopSet: 1 }));
    }
    return [
      ...carouselItems.map((item) => ({ ...item, _loopSet: 1 })),
      ...carouselItems.map((item) => ({ ...item, _loopSet: 2 })),
      ...carouselItems.map((item) => ({ ...item, _loopSet: 3 })),
    ];
  }, [carouselItems]);

  // Initialize scroll position to set 2 (middle set) ONLY when array is cloned (>= 5 items)
  useEffect(() => {
    if (carouselRef.current && carouselItems.length >= 5) {
      const container = carouselRef.current;
      const firstCard = container.querySelector<HTMLElement>(':scope > div');
      if (firstCard) {
        const gap = window.innerWidth >= 640 ? 16 : 12;
        const cardStep = firstCard.offsetWidth + gap;
        container.scrollLeft = -(cardStep * carouselItems.length);
      }
    } else if (carouselRef.current) {
      carouselRef.current.scrollLeft = 0;
    }
  }, [carouselItems.length]);

  const toggleLike = (id: string) => {
    setLikedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleScroll = (direction: 'next' | 'prev') => {
    if (!carouselRef.current || carouselItems.length === 0) return;
    const container = carouselRef.current;
    const firstCard = container.querySelector<HTMLElement>(':scope > div');
    const gap = window.innerWidth >= 640 ? 16 : 12;
    const cardStep = firstCard ? firstCard.offsetWidth + gap : container.clientWidth;

    if (carouselItems.length >= 5) {
      const singleSetWidth = cardStep * carouselItems.length;
      const currentScroll = Math.abs(container.scrollLeft);

      // If approaching set 3 (end), silently teleport back to set 2
      if (currentScroll >= singleSetWidth * 2 - cardStep) {
        container.scrollLeft = -(currentScroll - singleSetWidth);
      }
      // If approaching set 1 (start), silently teleport forward to set 2
      else if (currentScroll <= cardStep) {
        container.scrollLeft = -(currentScroll + singleSetWidth);
      }
    }

    if (direction === 'next') {
      container.scrollBy({ left: -cardStep, behavior: 'smooth' });
    } else {
      container.scrollBy({ left: cardStep, behavior: 'smooth' });
    }
  };

  return (
    <section
      id="best-sellers"
      className="relative z-20 w-full mt-3 sm:mt-5 lg:mt-6 pt-4 sm:pt-6 pb-4 sm:pb-6 px-4 sm:px-6 lg:px-8 w-[min(100%-2rem,1440px)] mx-auto scroll-mt-24 overflow-visible"
    >
      {/* Ambient Transparent Section Watermark behind blur */}
      <div 
        aria-hidden="true" 
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[90px] sm:text-[150px] md:text-[200px] lg:text-[250px] font-extrabold tracking-[0.12em] text-white/[0.022] uppercase"
      >
        BEST SELLERS
      </div>

      <div className="w-full flex flex-col relative z-10">
        
        {/* Clean Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-white/[0.08] mb-8">
          <div>
            <span className="text-[#d8f946] text-xs font-semibold tracking-wider">
              الأعلى طلباً • BigBoyz RC
            </span>
            <h2 className="text-[28px] sm:text-[36px] lg:text-[40px] font-bold text-white tracking-tight mt-1.5">
              السيارات الأكثر مبيعاً
            </h2>
          </div>
        </div>

      {/* Carousel Track Container or Empty State */}
      {carouselItems.length === 0 ? (
        <div className="py-12 text-center bg-[#171719] rounded-3xl border border-white/5 my-6 text-neutral-400">
          <p className="text-base font-semibold text-neutral-300">لا توجد منتجات الأكثر مبيعاً حالياً</p>
          <p className="text-xs text-neutral-500 mt-1">عند إضافة المنتجات من لوحة تحكم النظام ستظهر هنا تلقائياً</p>
        </div>
      ) : (
        <div className="relative z-10 mt-6 group/carousel">
          {/* Floating Side Navigation Button (Right / Prev in RTL) */}
          <button
            type="button"
            onClick={() => handleScroll('prev')}
            title="السابق"
            className="absolute right-0.5 sm:-right-5 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#18181a]/95 backdrop-blur-md border border-[#d8f946]/40 hover:border-[#d8f946] hover:bg-[#d8f946] text-white hover:text-black flex items-center justify-center transition-all cursor-pointer shadow-xl shadow-black/80 active:scale-95"
          >
            <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>

          {/* Floating Side Navigation Button (Left / Next in RTL) */}
          <button
            type="button"
            onClick={() => handleScroll('next')}
            title="التالي"
            className="absolute left-0.5 sm:-left-5 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#18181a]/95 backdrop-blur-md border border-[#d8f946]/40 hover:border-[#d8f946] hover:bg-[#d8f946] text-white hover:text-black flex items-center justify-center transition-all cursor-pointer shadow-xl shadow-black/80 active:scale-95"
          >
            <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>

          {/* Scrollable Track: Padded px-10 on mobile, px-3 on desktop for 4 full uncropped cards */}
          <div
            ref={carouselRef}
            className="flex items-stretch gap-3 sm:gap-4 overflow-x-auto scroll-smooth scrollbar-none py-3 px-10 sm:px-3 snap-x snap-mandatory"
          >
            {displayItems.map((product, idx) => {
              const isLiked = !!likedItems[product.id];

              return (
                <div
                  key={`${product.id}-loop-${product._loopSet}-${idx}`}
                  id={`best-seller-card-${product.id}-${product._loopSet}`}
                  onClick={() => onSelectProduct?.(product.id)}
                  className="shrink-0 w-full sm:w-[calc((100%-3.5rem)/3)] lg:w-[calc((100%-4.5rem)/4)] snap-center sm:snap-start snap-always group relative flex flex-col rounded-3xl bg-[#171719] border border-white/[0.08] hover:border-[#d8f946]/50 p-3.5 transition-all duration-300 hover:-translate-y-1 cursor-pointer shadow-lg"
                >
                  {/* Image Container */}
                  <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[#101012]">
                    <img
                      src={product.image}
                      alt={product.title}
                      loading={idx < 8 ? "eager" : "lazy"}
                      decoding="async"
                      {...({ fetchPriority: idx < 4 ? "high" : "auto" } as any)}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain p-1.5 transition-transform duration-500 group-hover:scale-105"
                    />

                    {/* Discount Badge */}
                    {product.discount && (
                      <span className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded-lg bg-red-500/20 text-red-400 text-[10px] font-bold border border-red-500/30">
                        خصم {product.discount}
                      </span>
                    )}

                    {/* Subtle Like Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleLike(product.id);
                      }}
                      aria-label={`Like ${product.title}`}
                      className={`absolute top-2 right-2 z-10 w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer ${
                        isLiked
                          ? 'bg-red-500/20 text-red-400'
                          : 'bg-black/50 text-white/80 hover:text-white hover:bg-black/70'
                      }`}
                    >
                      <Heart className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${isLiked ? 'fill-red-400' : ''}`} />
                    </button>
                  </div>

                  {/* Card Details */}
                  <div className="flex flex-col pt-2.5 sm:pt-3.5 pb-0.5">
                    <span className="text-[10px] sm:text-[11px] text-neutral-400 truncate">
                      {product.category}
                    </span>

                    <h3 className="text-xs sm:text-base font-semibold text-white tracking-tight mt-0.5 group-hover:text-[#d8f946] transition-colors truncate">
                      {product.title}
                    </h3>

                    {/* Price Row */}
                    <div className="flex items-baseline gap-1.5 mt-2 pt-2 border-t border-white/5">
                      <span className="text-xs sm:text-sm font-bold text-[#d8f946]">
                        {product.priceEgp}
                      </span>
                      {product.oldPrice && (
                        <span className="text-[10px] sm:text-xs text-neutral-500 line-through">
                          {product.oldPrice}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 mt-2.5 sm:mt-3 pt-2 sm:pt-2.5 border-t border-white/5">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectProduct?.(product.id);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold transition-colors cursor-pointer"
                        title="عرض التفاصيل والتوجه لصفحة المنتج"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#d8f946]" />
                        <span>التفاصيل</span>
                      </button>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          const fullProduct = getLiveWebsiteProductById(product.id);
                          if (fullProduct) {
                            const res = addProductToCart(fullProduct, fullProduct.sizes?.[0] || '', fullProduct.colors?.[0]?.name || '', 1);
                            if (res.success) {
                              showToast('تم إضافة المنتج للسلة بنجاح', 'success');
                            } else {
                              showToast(res.message || 'عفواً، المنتج غير متوفر بالمخزن', 'warning');
                            }
                          }
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl bg-[#d8f946] hover:bg-[#c2e438] text-black text-[11px] font-bold transition-colors cursor-pointer shadow-xs"
                        title="إضافة منتج للسلة"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>السلة</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      </div>
    </section>
  );
};

export const BestSellersSection = React.memo(BestSellersSectionComponent);
