import React, { useEffect } from 'react';
import { LimeSectionDivider } from '../LimeSectionDivider';
import { NotFoundPage } from '../NotFoundPage';
import { getLiveWebsiteProductById, getRelatedProducts, WebsiteProduct } from '../../services/productService';
import { getLiveStoreSettings } from '../../services/settingsService';
import { forceScrollToTop } from '../../utils/useSmoothScroll';
import { track } from '../../koko/tracking';
import { ProductGallery } from './ProductGallery';
import { ProductInfoSections } from './ProductInfoSections';
import { ProductPurchase } from './ProductPurchase';
import { Slot } from '../PageSlots';
import { RelatedProducts } from './RelatedProducts';
import { useVariantChoice } from './use-variant-choice';

interface ProductDetailsPageProps {
  productId: string;
  onBack: () => void;
  onSelectProduct: (id: string) => void;
  onOpenWallet?: () => void;
}

export const ProductDetailsPage: React.FC<ProductDetailsPageProps> = ({ productId, onBack, onSelectProduct, onOpenWallet }) => {
  const product = getLiveWebsiteProductById(productId);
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
  const related = React.useMemo(() => getRelatedProducts(product, 10), [product]);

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

      <Slot id="product_top_template" />

      {/* Main Upper Grid: Product Gallery & Product Details */}
      <div data-koko-block="product-main" className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start px-3 sm:px-5">
        <ProductGallery product={product} variantImage={choice.variant?.image} soldOut={!choice.buyable} />
        <ProductPurchase product={product} choice={choice} onOpenCheckout={onOpenCheckout} />
      </div>

      <Slot id="product_after_details_template" />

      <LimeSectionDivider />

      <div data-koko-block="product-info">
        <ProductInfoSections product={product} brandName={brandName} />
      </div>

      <div data-koko-block="related-products">
        <RelatedProducts products={related} brandName={brandName} onSelectProduct={onSelectProduct} />
      </div>

      <Slot id="product_bottom_template" />
    </div>
  );
};
