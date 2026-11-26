import React, { useState, useEffect } from 'react';
import {
  Star,
  ShoppingBag,
  Zap,
  Truck,
  ShieldCheck,
  RotateCcw,
  Award,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  Share2,
  Heart,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { getProductById, getRelatedProducts, Product } from '../data/products';
import { LimeSectionDivider } from './LimeSectionDivider';
import { SectionBackgroundTitle } from './SectionBackgroundTitle';
import { addProductToCart } from '../services/cartService';
import { getLiveStoreSettings, WebsiteStoreSettings } from '../services/settingsService';
import { getSystemProductRaw, getVariantForSelection, isVariantAvailable } from '../services/productService';
import { useToast } from '../context/ToastContext';
import { NotFoundPage } from './NotFoundPage';

import { forceScrollToTop } from '../utils/useSmoothScroll';

interface ProductDetailsPageProps {
  productId: string;
  onBack: () => void;
  onSelectProduct: (id: string) => void;
  onOpenWallet?: () => void;
  onNotFound?: () => void;
}

export const ProductDetailsPage: React.FC<ProductDetailsPageProps> = ({
  productId,
  onBack,
  onSelectProduct,
  onOpenWallet,
  onNotFound,
}) => {
  const { showToast } = useToast();
  const [product, setProduct] = useState<Product | undefined>(() => getProductById(productId));
  const [isInitializing, setIsInitializing] = useState<boolean>(!product);

  useEffect(() => {
    forceScrollToTop();
    const p = getProductById(productId);
    if (p) {
      setProduct(p);
      setIsInitializing(false);
    } else {
      setIsInitializing(true);
      const timer = setTimeout(() => {
        setProduct(getProductById(productId));
        setIsInitializing(false);
      }, 700);
      return () => clearTimeout(timer);
    }
  }, [productId]);

  useEffect(() => {
    const handleStorage = () => {
      const p = getProductById(productId);
      if (p) {
        setProduct(p);
        setIsInitializing(false);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [productId]);

  if (isInitializing) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 text-neutral-400">
        <div className="w-10 h-10 border-4 border-[#d8f946] border-t-transparent rounded-full animate-spin" />
        <span className="text-sm font-bold text-neutral-300">جاري تحميل تفاصيل المنتج...</span>
      </div>
    );
  }

  if (!product) {
    return <NotFoundPage onGoHome={onBack} />;
  }

  const relatedProducts = React.useMemo(() => getRelatedProducts(product.id, 10), [product.id]);
  const carouselProducts = relatedProducts;
  const relatedCarouselRef = React.useRef<HTMLDivElement>(null);
  const [storeSettings, setStoreSettings] = useState<WebsiteStoreSettings>(() => getLiveStoreSettings());

  useEffect(() => {
    const handleSettingsEvent = (e: any) => {
      setStoreSettings(e.detail || getLiveStoreSettings());
    };
    window.addEventListener('egy_settings_updated', handleSettingsEvent);
    return () => window.removeEventListener('egy_settings_updated', handleSettingsEvent);
  }, []);

  const displayRelatedProducts = React.useMemo(() => {
    return carouselProducts.length >= 5
      ? [
          ...carouselProducts.map((item) => ({ ...item, _loopSet: 1 })),
          ...carouselProducts.map((item) => ({ ...item, _loopSet: 2 })),
          ...carouselProducts.map((item) => ({ ...item, _loopSet: 3 })),
        ]
      : carouselProducts.map((item) => ({ ...item, _loopSet: 1 }));
  }, [carouselProducts]);

  useEffect(() => {
    if (relatedCarouselRef.current && carouselProducts.length >= 5) {
      const container = relatedCarouselRef.current;
      const firstCard = container.querySelector<HTMLElement>(':scope > div');
      if (firstCard) {
        const gap = window.innerWidth >= 640 ? 16 : 12;
        const cardStep = firstCard.offsetWidth + gap;
        container.scrollLeft = -(cardStep * carouselProducts.length);
      }
    } else if (relatedCarouselRef.current) {
      relatedCarouselRef.current.scrollLeft = 0;
    }
  }, [carouselProducts.length]);

  const handleScrollCarousel = (direction: 'prev' | 'next') => {
    if (!relatedCarouselRef.current || carouselProducts.length === 0) return;
    const container = relatedCarouselRef.current;
    const firstCard = container.querySelector<HTMLElement>(':scope > div');
    const gap = window.innerWidth >= 640 ? 16 : 12;
    const scrollAmount = firstCard ? firstCard.offsetWidth + gap : container.clientWidth;

    if (carouselProducts.length >= 5) {
      const singleSetWidth = scrollAmount * carouselProducts.length;
      const currentScroll = Math.abs(container.scrollLeft);

      if (currentScroll >= singleSetWidth * 2 - scrollAmount) {
        container.scrollLeft = -(currentScroll - singleSetWidth);
      } else if (currentScroll <= scrollAmount) {
        container.scrollLeft = -(currentScroll + singleSetWidth);
      }
    }

    if (direction === 'next') {
      container.scrollBy({ left: -scrollAmount, behavior: 'smooth' });
    } else {
      container.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  // Active States
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [activeTab, setActiveTab] = useState<'details' | 'shipping' | 'returns'>('details');
  const [selectedSize, setSelectedSize] = useState<string>(
    product.sizes && product.sizes.length > 0 ? product.sizes[0] : 'M'
  );
  const [selectedColor, setSelectedColor] = useState<number>(0);
  const [quantity, setQuantity] = useState<number>(1);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [isLiked, setIsLiked] = useState(false);
  const [addedToCartToast, setAddedToCartToast] = useState(false);

  // Collapsible Accordion Tabs State
  const [openAccordions, setOpenAccordions] = useState<Record<string, boolean>>({
    details: true,
    shipping: false,
    returns: false,
    whyProduct: false,
    faqs: false,
    reviews: false,
    benefits: false,
  });

  // Refs for each accordion item (for scroll-into-view)
  const accordionRefs = React.useRef<Record<string, HTMLDivElement | null>>({});

  const toggleAccordion = (key: string) => {
    setOpenAccordions((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  // Scroll to top instantly whenever product changes
  useEffect(() => {
    window.scrollTo(0, 0);
    setSelectedImageIndex(0);
    setQuantity(1);
    if (product.sizes && product.sizes.length > 0) {
      setSelectedSize(product.sizes[0]);
    }
  }, [productId]);

  const [selectedOptionsMap, setSelectedOptionsMap] = useState<Record<string, string>>({});

  const currentColorName = product.colors && product.colors[selectedColor] ? product.colors[selectedColor].name : '';
  const rawSysProd = React.useMemo(() => {
    return getSystemProductRaw(product.id) || product.rawSystemProduct || product;
  }, [product.id, product]);

  const rawOptions = rawSysProd?.options && Array.isArray(rawSysProd.options) && rawSysProd.options.length > 0
    ? rawSysProd.options
    : [];

  const displayOptions = rawOptions.length > 0
    ? rawOptions
    : [
        ...(product.sizes && product.sizes.length > 0 ? [{ id: 'sizes', title: 'المقاس', values: product.sizes }] : []),
        ...(product.colors && product.colors.length > 0 ? [{ id: 'colors', title: 'اللون', values: product.colors.map((c) => c.name) }] : []),
      ];

  const checkSizeAvailabilityForCurrentColor = (sz: string) => {
    const v = getVariantForSelection(rawSysProd, sz, currentColorName);
    if (!v && rawSysProd && Array.isArray(rawSysProd.variants) && rawSysProd.variants.length > 0) {
      return { exists: false, isAvailable: false, stock: 0 };
    }
    return isVariantAvailable(v, 1);
  };

  // Auto-select first available size when color changes if current size is out of stock
  useEffect(() => {
    if (product.sizes && product.sizes.length > 0) {
      const currentAvail = checkSizeAvailabilityForCurrentColor(selectedSize);
      if (!currentAvail.isAvailable) {
        const firstAvailable = product.sizes.find((sz) => checkSizeAvailabilityForCurrentColor(sz).isAvailable);
        if (firstAvailable) {
          setSelectedSize(firstAvailable);
        }
      }
    }
  }, [selectedColor, productId]);

  const currentSelectedVariant = getVariantForSelection(rawSysProd, selectedSize, currentColorName, selectedOptionsMap);
  const currentVariantAvail = isVariantAvailable(currentSelectedVariant, quantity, rawSysProd);
  const isCurrentVariantBuyable = currentVariantAvail.isAvailable;

  const handleQuantityChange = (type: 'inc' | 'dec') => {
    if (type === 'inc') {
      if (currentVariantAvail.manageInventory && !currentVariantAvail.allowBackorder && quantity >= currentVariantAvail.stock) {
        return;
      }
      setQuantity((prev) => prev + 1);
    } else if (type === 'dec' && quantity > 1) {
      setQuantity((prev) => prev - 1);
    }
  };

  const getSelectedProductWithVariantPrice = (): Product => {
    if (currentSelectedVariant && currentSelectedVariant.price > 0) {
      return {
        ...product,
        price: `${currentSelectedVariant.price} ج.م`,
        oldPrice: currentSelectedVariant.compareAtPrice && currentSelectedVariant.compareAtPrice > currentSelectedVariant.price ? `${currentSelectedVariant.compareAtPrice} ج.م` : product.oldPrice,
      };
    }
    return product;
  };

  const handleAddToCart = () => {
    if (!isCurrentVariantBuyable) {
      showToast('عفواً، الكمية المطلوبة غير متوفرة حالياً بالمخزن', 'error');
      return;
    }
    const colorName = product.colors && product.colors[selectedColor] ? product.colors[selectedColor].name : 'افتراضي';
    const targetProduct = getSelectedProductWithVariantPrice();
    const res = addProductToCart(targetProduct, selectedSize, colorName, quantity);
    if (res.success) {
      showToast('تمت الإضافة للسلة بنجاح', 'success');
    } else {
      showToast(res.message || 'عفواً، الكمية المطلوبة غير متوفرة حالياً بالمخزن', 'warning');
    }
  };

  const handleBuyNow = () => {
    if (!isCurrentVariantBuyable) {
      showToast('عفواً، الكمية المطلوبة غير متوفرة حالياً بالمخزن', 'error');
      return;
    }
    const colorName = product.colors && product.colors[selectedColor] ? product.colors[selectedColor].name : 'افتراضي';
    const targetProduct = getSelectedProductWithVariantPrice();
    addProductToCart(targetProduct, selectedSize, colorName, quantity);
    if (onOpenWallet) {
      onOpenWallet();
    }
  };

  const toggleFaq = (index: number) => {
    setOpenFaqIndex((prev) => (prev === index ? null : index));
  };

  return (
    <div dir="rtl" className="relative overflow-hidden w-full pt-24 sm:pt-28 lg:pt-32 pb-16 text-white">
      {/* Ambient Transparent Section Watermark behind blur */}
      <div 
        aria-hidden="true" 
        className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[80px] sm:text-[150px] md:text-[200px] lg:text-[250px] font-extrabold tracking-[0.14em] text-white/[0.022] uppercase"
      >
        {(product.category || 'PRODUCT DETAILS').toUpperCase()}
      </div>

      {/* Toast notification for Add to Cart */}
      {addedToCartToast && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-5 py-3 rounded-full bg-[#18181a] border border-[#d8f946] text-white shadow-2xl shadow-[#d8f946]/20 animate-bounce">
          <CheckCircle2 className="w-5 h-5 text-[#d8f946]" />
          <span className="text-sm font-semibold">
            تمت إضافة "{product.title}" إلى السلة بنجاح!
          </span>
        </div>
      )}

      {/* Main Upper Grid: Product Gallery (Right/Main) & Product Details (Left) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start px-3 sm:px-5">
        
        {/* ================= 1. PRODUCT IMAGE GALLERY WITH SIDE THUMBNAILS (7 Columns on LG) ================= */}
        <div className="lg:col-span-7 flex flex-col justify-start gap-3 h-full">
          {/* Main Display Image */}
          <div className="relative w-full aspect-[4/3] max-h-[340px] sm:max-h-[380px] lg:max-h-[420px] rounded-2xl overflow-hidden group shadow-lg bg-[#101012] flex items-center justify-center p-2">
            <img
              src={currentSelectedVariant?.image || (product.images && product.images[selectedImageIndex] ? product.images[selectedImageIndex] : product.images?.[0])}
              alt={product.title}
              className="w-full h-full object-contain transition-transform duration-700 group-hover:scale-105"
            />
            {/* Soft gradient overlay */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />

            {/* Badges on Top Right */}
            <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5">
              <span className="px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-[11px] font-bold text-[#d8f946] border border-[#d8f946]/30">
                {product.category}
              </span>
              {!isCurrentVariantBuyable && (
                <span className="px-3 py-1 rounded-full bg-red-600/80 backdrop-blur-md text-[11px] font-bold text-white border border-red-500/50">
                  نفدت الكمية بالمخزن
                </span>
              )}
            </div>

            {/* Gallery Navigation Arrows */}
            {product.images && product.images.length > 1 && (
              <>
                <button
                  onClick={() => setSelectedImageIndex((prev) => (prev > 0 ? prev - 1 : product.images.length - 1))}
                  className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/80 transition-colors border border-white/10"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setSelectedImageIndex((prev) => (prev < product.images.length - 1 ? prev + 1 : 0))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/80 transition-colors border border-white/10"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          {/* Thumbnails Row */}
          {product.images && product.images.length > 1 && (
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1 scrollbar-none">
              {product.images.map((img, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedImageIndex(idx)}
                  className={`relative w-16 h-18 sm:w-18 sm:h-20 rounded-lg overflow-hidden shrink-0 border-2 transition-all cursor-pointer bg-[#101012] flex items-center justify-center p-1 ${
                    selectedImageIndex === idx
                      ? 'border-[#d8f946] scale-105 shadow-md shadow-[#d8f946]/20'
                      : 'border-white/10 opacity-60 hover:opacity-100 hover:border-white/30'
                  }`}
                >
                  <img src={img} alt="" className="w-full h-full object-contain" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ================= 2. PRODUCT DETAILS & OPTIONS (5 Columns on LG - FRAMELESS WITHOUT BOXED CONTAINER) ================= */}
        <div className="lg:col-span-5 flex flex-col justify-start gap-4 sm:gap-5 p-0 sm:p-1 h-full">

          {/* Title & Rating */}
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight">
              {product.title}
            </h1>
            {(product.subtitle || rawSysProd?.subtitle) && (
              <p className="text-xs sm:text-sm text-[#d8f946] font-medium leading-relaxed mt-1">
                {product.subtitle || rawSysProd?.subtitle}
              </p>
            )}
            <div className="flex items-center gap-3 text-xs">
              <div className="flex items-center gap-1 text-amber-400 font-bold bg-amber-400/10 px-2 py-0.5 rounded-full border border-amber-400/20">
                <Star className="w-3.5 h-3.5 fill-amber-400" />
                <span>{product.rating}</span>
              </div>
              <span className="text-neutral-400">({product.reviewsCount} تقييماً معتمداً)</span>
            </div>
          </div>

          {/* Price & Discount */}
          <div className="flex items-baseline gap-3">
            <span className="text-3xl sm:text-4xl font-extrabold text-[#d8f946]">
              {getSelectedProductWithVariantPrice().price}
            </span>
            {getSelectedProductWithVariantPrice().oldPrice && (
              <span className="text-lg text-neutral-500 line-through font-medium">
                {getSelectedProductWithVariantPrice().oldPrice}
              </span>
            )}
            {product.discount && (
              <span className="text-xs px-2.5 py-0.5 rounded bg-red-500/20 text-red-400 font-bold border border-red-500/30">
                وفر {product.discount}
              </span>
            )}
          </div>

          {/* Dynamic Options Section (Sizes, Colors, or Custom Options as Text Buttons) */}
          {displayOptions.length > 0 && (
            <div className="flex flex-col gap-4">
              {displayOptions.map((opt, optIdx) => {
                const isSizeOpt = opt.title.includes('مقاس') || opt.title.toLowerCase().includes('size');
                const isColorOpt = opt.title.includes('لون') || opt.title.toLowerCase().includes('color');

                let currentSelectedVal = '';
                if (isSizeOpt) {
                  currentSelectedVal = selectedSize;
                } else if (isColorOpt) {
                  currentSelectedVal = currentColorName || (product.colors && product.colors[selectedColor]?.name) || opt.values[0] || '';
                } else {
                  currentSelectedVal = selectedOptionsMap[opt.title] || opt.values[0] || '';
                }

                return (
                  <div key={opt.id || optIdx} className="flex flex-col gap-2.5">
                    <label className="text-xs font-semibold text-neutral-300 flex items-center justify-between">
                      <span>
                        {opt.title}: <strong className="text-[#d8f946]">{currentSelectedVal}</strong>
                      </span>
                      {isSizeOpt && <span className="text-neutral-400 font-normal">دليل المقاسات المعياري</span>}
                    </label>

                    <div className="flex items-center gap-2.5 flex-wrap">
                      {opt.values.map((val) => {
                        let isAvailable = true;
                        if (isSizeOpt) {
                          isAvailable = checkSizeAvailabilityForCurrentColor(val).isAvailable;
                        } else if (isColorOpt) {
                          const targetVar = getVariantForSelection(rawSysProd, selectedSize, val);
                          isAvailable = isVariantAvailable(targetVar, 1).isAvailable;
                        } else {
                          const targetVar = getVariantForSelection(rawSysProd, selectedSize, val);
                          isAvailable = isVariantAvailable(targetVar, 1).isAvailable;
                        }

                        const isDisabled = !isAvailable;
                        const isSelected = currentSelectedVal === val;

                        const handleSelect = () => {
                          if (isDisabled) return;
                          if (isSizeOpt) {
                            setSelectedSize(val);
                          } else if (isColorOpt) {
                            const colorIdx = product.colors?.findIndex((c) => c.name === val);
                            if (colorIdx !== undefined && colorIdx >= 0) {
                              setSelectedColor(colorIdx);
                            }
                          } else {
                            setSelectedOptionsMap((prev) => ({ ...prev, [opt.title]: val }));
                          }
                        };

                        return (
                          <button
                            key={val}
                            onClick={handleSelect}
                            disabled={isDisabled}
                            title={isDisabled ? `غير متاح بالمخزن (${val})` : `اختيار ${opt.title} ${val}`}
                            className={`px-4 py-2 rounded-xl text-sm font-bold transition-all border ${
                              isDisabled
                                ? 'bg-[#121214] border-red-500/20 text-neutral-500 line-through opacity-40 cursor-not-allowed'
                                : isSelected
                                ? 'bg-[#d8f946] text-black border-[#d8f946] shadow-md shadow-[#d8f946]/20 cursor-pointer'
                                : 'bg-[#18181a] border-white/10 text-neutral-300 hover:border-white/30 hover:text-white cursor-pointer'
                            }`}
                          >
                            <span>{val}</span>
                            {isDisabled && <span className="text-[10px] mr-1 text-red-400 font-normal">(نفد)</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Availability Alert if variant stock is 0 */}
          {!isCurrentVariantBuyable && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-semibold flex items-center gap-2.5">
              <div className="w-2 h-2 rounded-full bg-red-500" />
              <span>
                عفواً! المقاس واللون المختار (<strong>{selectedSize} / {currentColorName}</strong>) نفد من المخزون وغير متاح للشراء حالياً
              </span>
            </div>
          )}

          {/* Quantity Selector & Action CTAs */}
          <div className="flex flex-col sm:flex-row items-stretch gap-3.5 pt-1">
            {/* Quantity Selector */}
            <div className="flex items-center justify-between border border-white/10 bg-[#18181a] rounded-xl px-3 py-2 sm:w-36 shrink-0">
              <button
                onClick={() => handleQuantityChange('dec')}
                disabled={quantity <= 1 || !isCurrentVariantBuyable}
                className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-white flex items-center justify-center text-lg font-bold disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                -
              </button>
              <span className="text-base font-bold text-white px-2">
                {quantity}
              </span>
              <button
                onClick={() => handleQuantityChange('inc')}
                disabled={!isCurrentVariantBuyable || (currentVariantAvail.manageInventory && !currentVariantAvail.allowBackorder && quantity >= currentVariantAvail.stock)}
                className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-white flex items-center justify-center text-lg font-bold disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                +
              </button>
            </div>

            {/* Add to Cart Button */}
            <button
              onClick={handleAddToCart}
              disabled={!isCurrentVariantBuyable}
              className={`flex-1 inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl border font-bold text-sm transition-all ${
                !isCurrentVariantBuyable
                  ? 'bg-neutral-800/80 border-neutral-700 text-neutral-500 cursor-not-allowed opacity-50'
                  : 'border-[#d8f946]/40 bg-[#d8f946]/10 hover:bg-[#d8f946]/20 text-[#d8f946] cursor-pointer'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{isCurrentVariantBuyable ? 'أضف إلى السلة' : 'غير متوفر بالمخزن'}</span>
            </button>
          </div>

          {/* Buy Now Primary CTA */}
          <button
            onClick={handleBuyNow}
            disabled={!isCurrentVariantBuyable}
            className={`w-full inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-xl font-extrabold text-base transition-all ${
              !isCurrentVariantBuyable
                ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed opacity-50 shadow-none border border-neutral-700'
                : 'bg-[#d8f946] hover:bg-[#c2e438] text-black shadow-xl shadow-[#d8f946]/25 transform hover:-translate-y-0.5 cursor-pointer'
            }`}
          >
            <Zap className={`w-5 h-5 ${isCurrentVariantBuyable ? 'fill-black' : 'fill-neutral-500'}`} />
            <span>{isCurrentVariantBuyable ? 'اشترِ الآن مباشرة' : 'غير متاح للطلب الآن'}</span>
          </button>
        </div>
      </div>

      {/* Lime Divider between Main Grid and Tabs */}
      <LimeSectionDivider />

      {/* ================= UNIFIED TRANSPARENT BLACK ACCORDION TABS CONTAINER ================= */}
      <div className="relative w-full mt-4 sm:mt-6">
        <SectionBackgroundTitle title="SPECIFICATIONS" subtitle="تفاصيل وضمانات المنتج" />

        {/* Accordion items without wrapper container */}
        <div className="relative z-10 w-full space-y-3 px-3 sm:px-5">
          
          {/* 1. Tab / Accordion: تفاصيل ومواصفات المنتج */}
          <div ref={(el) => { accordionRefs.current['details'] = el; }} className="w-full rounded-xl sm:rounded-2xl border border-white/[0.07] bg-white/[0.02] overflow-hidden transition-all scroll-mt-24">
            <button
              onClick={() => toggleAccordion('details')}
              className="w-full p-4 sm:p-5 flex items-center justify-between text-right gap-3 cursor-pointer hover:bg-white/[0.03] transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                  openAccordions.details ? 'bg-[#d8f946] text-black' : 'bg-white/5 text-[#d8f946]'
                }`}>
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white">تفاصيل المنتج ومواصفات القطعة</h3>
                  <span className="text-[11px] text-neutral-400">الخامات، القصات، والوصف الدقيق</span>
                </div>
              </div>
              <div className={`w-7 h-7 rounded-full bg-white/5 flex items-center justify-center shrink-0 text-neutral-400 transition-transform duration-300 ${
                openAccordions.details ? 'rotate-180 bg-[#d8f946] text-black' : ''
              }`}>
                <ChevronDown className="w-4 h-4" />
              </div>
            </button>
            <div className={openAccordions.details ? 'block transition-opacity duration-150' : 'hidden'}>
              <div>
                <div className="px-4 pb-5 sm:px-5 sm:pb-6 pt-2 text-xs sm:text-sm text-neutral-300 leading-relaxed border-t border-white/[0.05] bg-black/20">
                  <p className="whitespace-pre-line leading-relaxed">
                    {rawSysProd?.description || product.fullDescription || product.subtitle || product.title}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 2. Tab / Accordion: سياسة الشحن والتوصيل */}
          {product.shippingPolicy && product.shippingPolicy.trim() !== '' && (
            <>
              <LimeSectionDivider />
              <div ref={(el) => { accordionRefs.current['shipping'] = el; }} className="w-full rounded-xl sm:rounded-2xl border border-white/[0.07] bg-white/[0.02] overflow-hidden transition-all scroll-mt-24">
                <button
                  onClick={() => toggleAccordion('shipping')}
                  className="w-full p-4 sm:p-5 flex items-center justify-between text-right gap-3 cursor-pointer hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                      openAccordions.shipping ? 'bg-[#d8f946] text-black' : 'bg-white/5 text-[#d8f946]'
                    }`}>
                      <Truck className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-white">سياسة الشحن ومواعيد التوصيل</h3>
                      <span className="text-[11px] text-neutral-400">شحن سريع لجميع المحافظات مع المعاينة قبل الاستلام</span>
                    </div>
                  </div>
                  <div className={`w-7 h-7 rounded-full bg-white/5 flex items-center justify-center shrink-0 text-neutral-400 transition-transform duration-300 ${
                    openAccordions.shipping ? 'rotate-180 bg-[#d8f946] text-black' : ''
                  }`}>
                    <ChevronDown className="w-4 h-4" />
                  </div>
                </button>
                <div className={openAccordions.shipping ? 'block transition-opacity duration-150' : 'hidden'}>
                  <div>
                    <div className="px-4 pb-5 sm:px-5 sm:pb-6 pt-2 text-xs sm:text-sm text-neutral-300 leading-relaxed border-t border-white/[0.05] bg-black/20">
                      <p className="whitespace-pre-line leading-relaxed">
                        {product.shippingPolicy}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* 3. Tab / Accordion: سياسة الاستبدال والاسترجاع */}
          {product.returnPolicy && product.returnPolicy.trim() !== '' && (
            <>
              <LimeSectionDivider />
              <div ref={(el) => { accordionRefs.current['returns'] = el; }} className="w-full rounded-xl sm:rounded-2xl border border-white/[0.07] bg-white/[0.02] overflow-hidden transition-all scroll-mt-24">
                <button
                  onClick={() => toggleAccordion('returns')}
                  className="w-full p-4 sm:p-5 flex items-center justify-between text-right gap-3 cursor-pointer hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                      openAccordions.returns ? 'bg-[#d8f946] text-black' : 'bg-white/5 text-[#d8f946]'
                    }`}>
                      <RotateCcw className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-white">سياسة الاستبدال والاسترجاع والضمان</h3>
                      <span className="text-[11px] text-neutral-400">استبدال سهل وسريع خلال 14 يوماً</span>
                    </div>
                  </div>
                  <div className={`w-7 h-7 rounded-full bg-white/5 flex items-center justify-center shrink-0 text-neutral-400 transition-transform duration-300 ${
                    openAccordions.returns ? 'rotate-180 bg-[#d8f946] text-black' : ''
                  }`}>
                    <ChevronDown className="w-4 h-4" />
                  </div>
                </button>
                <div className={openAccordions.returns ? 'block transition-opacity duration-150' : 'hidden'}>
                  <div>
                    <div className="px-4 pb-5 sm:px-5 sm:pb-6 pt-2 text-xs sm:text-sm text-neutral-300 leading-relaxed border-t border-white/[0.05] bg-black/20">
                      <p className="whitespace-pre-line leading-relaxed">
                        {product.returnPolicy}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* 4. لماذا تختار هذا المنتج - Always Visible Cards */}
          {product.whyProduct && product.whyProduct.length > 0 && (
            <>
              <LimeSectionDivider />
              <div className="w-full">
                <div className="flex items-center gap-2.5 px-1 mb-3">
                  <div className="w-7 h-7 rounded-lg bg-white/5 flex items-center justify-center text-[#d8f946]">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-white">لماذا تختار هذا المنتج؟</h3>
                    <span className="text-[11px] text-neutral-400">مميزات ومواصفات تصنيع فريدة</span>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {product.whyProduct.map((point, idx) => (
                    <div key={idx} className="flex items-start gap-3 p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.07]">
                      <div className="w-7 h-7 shrink-0 rounded-full bg-[#d8f946] text-black font-extrabold flex items-center justify-center text-xs mt-0.5">
                        {idx + 1}
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-white mb-0.5">{point.title}</h4>
                        <p className="text-xs text-neutral-400 leading-relaxed">{point.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* 5. Tab / Accordion: الأسئلة الشائعة */}
          {product.faqs && product.faqs.length > 0 && (
            <>
              <LimeSectionDivider />
              <div ref={(el) => { accordionRefs.current['faqs'] = el; }} className="w-full rounded-xl sm:rounded-2xl border border-white/[0.07] bg-white/[0.02] overflow-hidden transition-all scroll-mt-24">
                <button
                  onClick={() => toggleAccordion('faqs')}
                  className="w-full p-4 sm:p-5 flex items-center justify-between text-right gap-3 cursor-pointer hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                      openAccordions.faqs ? 'bg-[#d8f946] text-black' : 'bg-white/5 text-[#d8f946]'
                    }`}>
                      <Award className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-white">الأسئلة الشائعة والإجابات</h3>
                      <span className="text-[11px] text-neutral-400">إجابات سريعة حول المقاسات، الغسيل، والشحن</span>
                    </div>
                  </div>
                  <div className={`w-7 h-7 rounded-full bg-white/5 flex items-center justify-center shrink-0 text-neutral-400 transition-transform duration-300 ${
                    openAccordions.faqs ? 'rotate-180 bg-[#d8f946] text-black' : ''
                  }`}>
                    <ChevronDown className="w-4 h-4" />
                  </div>
                </button>
                <div className={openAccordions.faqs ? 'block transition-opacity duration-150' : 'hidden'}>
                  <div>
                    <div className="px-4 pb-5 sm:px-5 sm:pb-6 pt-3 border-t border-white/[0.05] bg-black/20 flex flex-col gap-2.5">
                      {product.faqs.map((faq, idx) => {
                        const isFaqOpen = openFaqIndex === idx;
                        return (
                          <div key={idx} className="w-full rounded-xl bg-white/[0.03] border border-white/5 overflow-hidden">
                            <button
                              onClick={() => toggleFaq(idx)}
                              className="w-full p-3 sm:p-4 flex items-center justify-between text-right gap-3 cursor-pointer hover:bg-white/[0.02]"
                            >
                              <span className="text-xs sm:text-sm font-semibold text-white">{faq.question}</span>
                              <ChevronDown className={`w-4 h-4 text-neutral-400 transition-transform duration-300 ${isFaqOpen ? 'rotate-180 text-[#d8f946]' : ''}`} />
                            </button>
                            <div className={isFaqOpen ? 'block transition-opacity duration-150' : 'hidden'}>
                              <div>
                                <div className="px-3.5 pb-4 pt-1 text-xs text-neutral-300 leading-relaxed border-t border-white/[0.03] bg-black/30">
                                  {faq.answer}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* 6. Tab / Accordion: آراء وتقييمات العملاء */}
          {product.reviews && product.reviews.length > 0 && (
            <>
              <LimeSectionDivider />
              <div ref={(el) => { accordionRefs.current['reviews'] = el; }} className="w-full rounded-xl sm:rounded-2xl border border-white/[0.07] bg-white/[0.02] overflow-hidden transition-all scroll-mt-24">
                <button
                  onClick={() => toggleAccordion('reviews')}
                  className="w-full p-4 sm:p-5 flex items-center justify-between text-right gap-3 cursor-pointer hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                      openAccordions.reviews ? 'bg-[#d8f946] text-black' : 'bg-white/5 text-[#d8f946]'
                    }`}>
                      <Star className="w-4 h-4 fill-current" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-white">آراء وتقييمات العملاء ({product.reviewsCount})</h3>
                      <span className="text-[11px] text-neutral-400">تجارب حقيقية وتقييم {product.rating} من 5 نجوم</span>
                    </div>
                  </div>
                  <div className={`w-7 h-7 rounded-full bg-white/5 flex items-center justify-center shrink-0 text-neutral-400 transition-transform duration-300 ${
                    openAccordions.reviews ? 'rotate-180 bg-[#d8f946] text-black' : ''
                  }`}>
                    <ChevronDown className="w-4 h-4" />
                  </div>
                </button>
                <div className={openAccordions.reviews ? 'block transition-opacity duration-150' : 'hidden'}>
                  <div className="overflow-hidden">
                    <div className="px-4 pb-5 sm:px-5 sm:pb-6 pt-3 border-t border-white/[0.05] bg-black/20">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                        {product.reviews.map((rev) => (
                          <div key={rev.id} className="p-4 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col justify-between gap-3">
                            <div className="flex flex-col gap-2.5">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                  <img src={rev.avatar} alt={rev.name} referrerPolicy="no-referrer" className="w-8 h-8 rounded-full object-cover border border-[#d8f946]/40" />
                                  <div>
                                    <h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1">
                                      <span>{rev.name}</span>
                                      {rev.verified && <CheckCircle2 className="w-3 h-3 text-[#d8f946]" />}
                                    </h4>
                                    <span className="text-[10px] text-neutral-400">{rev.date}</span>
                                  </div>
                                </div>
                              </div>
                              <div className="flex text-amber-400">
                                {[...Array(5)].map((_, i) => (
                                  <Star key={i} className={`w-3 h-3 ${i < Math.floor(rev.rating) ? 'fill-amber-400 text-amber-400' : 'text-neutral-600'}`} />
                                ))}
                              </div>
                              <p className="text-xs text-neutral-300 leading-relaxed italic">"{rev.comment}"</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* 7. خدمات ومزايا الشراء - Always Visible Cards */}
          {product.benefits && product.benefits.length > 0 && (
            <>
              <LimeSectionDivider />
              <div className="w-full">
                <div className="flex items-center gap-2.5 px-1 mb-3">
                  <div className="w-7 h-7 rounded-lg bg-white/5 flex items-center justify-center text-[#d8f946]">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-white">خدمات ومزايا الشراء من EGY Order</h3>
                    <span className="text-[11px] text-neutral-400">شحن سريع، فحص، استبدال، وجودة معتمدة</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {product.benefits.map((benefit, idx) => (
                    <div key={idx} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.07] flex flex-col gap-2 group hover:border-[#d8f946]/30 transition-colors">
                      <div className="w-9 h-9 rounded-lg bg-[#d8f946]/10 border border-[#d8f946]/20 text-[#d8f946] flex items-center justify-center">
                        {idx === 0 && <Truck className="w-4 h-4" />}
                        {idx === 1 && <ShieldCheck className="w-4 h-4" />}
                        {idx === 2 && <RotateCcw className="w-4 h-4" />}
                        {idx === 3 && <Award className="w-4 h-4" />}
                      </div>
                      <h4 className="text-xs sm:text-sm font-bold text-white group-hover:text-[#d8f946] transition-colors">{benefit.title}</h4>
                      <p className="text-[11px] text-neutral-400 leading-relaxed">{benefit.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

        </div>
      </div>

      {/* ================= RELATED PRODUCTS CAROUSEL (Edge-to-Edge Clean Container) ================= */}
      <div className="relative w-full mt-8 sm:mt-12">
        <SectionBackgroundTitle title="YOU MAY ALSO LIKE" subtitle="تشكيلة منتجات قد تعجبك" />
        <div className="relative z-10 w-full rounded-2xl sm:rounded-3xl bg-black/30 backdrop-blur-md border border-white/[0.06] p-4 sm:p-6 shadow-xl overflow-visible">
          {/* Header Row with Title */}
          <div className="flex items-center justify-between mb-5 pb-3 border-b border-white/[0.08]">
            <div>
              <span className="text-[#d8f946] text-xs font-semibold tracking-wider">
                اكتشف التشكيلة • EGY Order
              </span>
              <h3 className="text-xl sm:text-2xl font-extrabold text-white mt-0.5">
                منتجات قد تعجبك
              </h3>
            </div>
          </div>

          {/* Carousel Track Container with Floating Side Navigation Buttons */}
          <div className="relative group/carousel">
            <button
              type="button"
              onClick={() => handleScrollCarousel('prev')}
              title="السابق"
              className="absolute right-0.5 sm:-right-4 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#18181a]/95 backdrop-blur-md border border-[#d8f946]/40 hover:border-[#d8f946] hover:bg-[#d8f946] text-white hover:text-black flex items-center justify-center transition-all cursor-pointer shadow-xl shadow-black/80 active:scale-95"
            >
              <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
            <button
              type="button"
              onClick={() => handleScrollCarousel('next')}
              title="التالي"
              className="absolute left-0.5 sm:-left-4 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#18181a]/95 backdrop-blur-md border border-[#d8f946]/40 hover:border-[#d8f946] hover:bg-[#d8f946] text-white hover:text-black flex items-center justify-center transition-all cursor-pointer shadow-xl shadow-black/80 active:scale-95"
            >
              <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>

            <div
              ref={relatedCarouselRef}
              className="flex items-stretch gap-3 sm:gap-4 overflow-x-auto scroll-smooth scrollbar-none py-3 px-10 sm:px-3 snap-x snap-mandatory"
            >
              {displayRelatedProducts.map((rel, idx) => (
                <div
                  key={`${rel.id}-loop-${rel._loopSet}-${idx}`}
                  onClick={() => onSelectProduct(rel.id)}
                  className="shrink-0 w-full sm:w-[calc((100%-3.5rem)/3)] lg:w-[calc((100%-4.5rem)/4)] snap-center sm:snap-start snap-always group relative flex flex-col rounded-3xl bg-white/[0.02] border border-white/[0.08] hover:border-[#d8f946]/50 p-3.5 transition-all duration-300 hover:-translate-y-1 cursor-pointer shadow-lg"
                >
                  <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[#101012]">
                    <img
                      src={rel.images[0]}
                      alt={rel.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain p-2 transition-transform duration-500 group-hover:scale-105"
                    />
                    {rel.discount && (
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-red-500/20 text-red-400 text-[10px] font-bold border border-red-500/30">
                        {rel.discount}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col pt-2.5 sm:pt-3.5 pb-0.5">
                    <span className="text-[10px] sm:text-[11px] text-neutral-400 truncate">{rel.category}</span>
                    <h4 className="text-xs sm:text-sm font-semibold text-white tracking-tight mt-0.5 group-hover:text-[#d8f946] transition-colors truncate">
                      {rel.title}
                    </h4>
                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/5">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-xs sm:text-sm font-bold text-[#d8f946]">{rel.price}</span>
                        {rel.oldPrice && (
                          <span className="text-[10px] sm:text-xs text-neutral-500 line-through">{rel.oldPrice}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 text-amber-400 text-[10px] sm:text-xs font-bold">
                        <Star className="w-3 h-3 fill-amber-400" />
                        <span>{rel.rating}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
