import React, { useEffect } from 'react';
import { LimeSectionDivider } from '../LimeSectionDivider';
import { NotFoundPage } from '../NotFoundPage';
import { getLiveWebsiteProducts, WebsiteProduct } from '../../services/productService';
import { useProduct, useProductList } from '../../coco/product-reads';
import { getLiveStoreSettings } from '../../services/settingsService';
import { forceScrollToTop } from '../../utils/useSmoothScroll';
import { track } from '../../coco/tracking';
import { ProductGallery } from './ProductGallery';
import { ProductInfoSections } from './ProductInfoSections';
import { ProductPurchase } from './ProductPurchase';
import { RelatedProducts } from './RelatedProducts';
import { useVariantChoice } from './use-variant-choice';

interface ProductDetailsPageProps {
  productId: string;
  onBack: () => void;
  onSelectProduct: (id: string) => void;
  onOpenWallet?: () => void;
}

export const ProductDetailsPage: React.FC<ProductDetailsPageProps> = ({ productId, onBack, onSelectProduct, onOpenWallet }) => {
  const product = useProduct(productId);
  if (product === undefined)
    return (
      <div dir="rtl" role="status" className="min-h-[50vh] flex items-center justify-center text-sm text-neutral-400">
        جاري تحميل المنتج...
      </div>
    );
  if (!product) return <NotFoundPage onGoHome={onBack} />;
  // The key remounts the whole view per product, so every choice (variant, image, quantity,
  // carousel position) starts from its initial state instead of carrying the last product's.
  return <ProductView key={product.id} product={product} onSelectProduct={onSelectProduct} onOpenCheckout={onOpenWallet} />;
};

interface ProductViewProps {
  product: WebsiteProduct;
  onSelectProduct: (id: string) => void;
  onOpenCheckout?: () => void;
}

const ProductView: React.FC<ProductViewProps> = ({ product, onSelectProduct, onOpenCheckout }) => {
  const choice = useVariantChoice(product);
  const brandName = getLiveStoreSettings().brandName;
  // Other products, from the same category first.
  const same = useProductList({ category: product.category }, 11).items;
  const ids = same.map((p) => p.id).join();
  const related = React.useMemo(
    () => [...new Map([...same, ...getLiveWebsiteProducts()].map((p) => [p.id, p])).values()].filter((p) => p.id !== product.id).slice(0, 10),
    [product, ids], // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    forceScrollToTop();
    track('ViewContent', { value: product.priceValue, items: [{ id: product.id, name: product.title, price: product.priceValue, quantity: 1 }] });
  }, [product.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div dir="rtl" className="relative overflow-hidden w-full pt-24 sm:pt-28 lg:pt-32 pb-16 text-white">
      {/* Ambient Transparent Section Watermark behind blur */}
      <div
        aria-hidden="true"
        className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[80px] sm:text-[150px] md:text-[200px] lg:text-[250px] font-extrabold tracking-[0.14em] text-white/[0.022] uppercase"
      >
        {product.category || product.title}
      </div>

      {/* Main Upper Grid: Product Gallery & Product Details */}
      <div data-coco-block="product-main" className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start px-3 sm:px-5">
        <ProductGallery product={product} variantImage={choice.variant?.image} soldOut={!choice.buyable} />
        <ProductPurchase product={product} choice={choice} onOpenCheckout={onOpenCheckout} />
      </div>

      <LimeSectionDivider />

      <div data-coco-block="product-info">
        <ProductInfoSections product={product} brandName={brandName} />
      </div>

      <div data-coco-block="related-products">
        <RelatedProducts products={related} brandName={brandName} onSelectProduct={onSelectProduct} />
      </div>
    </div>
  );
};
