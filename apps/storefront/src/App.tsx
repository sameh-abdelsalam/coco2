/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { BackgroundGlows } from './components/BackgroundGlows';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { BestSellersSection } from './components/BestSellersSection';
import { CrossedMarqueeDivider } from './components/CrossedMarqueeDivider';
import { CategoryProductsSection } from './components/CategoryProductsSection';
import { TrendingSection } from './components/TrendingSection';
import { ArtistSection } from './components/ArtistSection';
import { Partners } from './components/Partners';
import { Newsletter } from './components/Newsletter';
import { Footer } from './components/Footer';
import { WalletModal } from './components/WalletModal';
import { FontShowcase } from './components/FontShowcase';
import { ProductDetailsPage } from './components/ProductDetailsPage';
import { CartPage } from './components/CartPage';
import { CategoriesPage } from './components/CategoriesPage';
import { CategoryProductsPage } from './components/CategoryProductsPage';
import { OrderSuccessPage } from './components/OrderSuccessPage';
import { NotFoundPage } from './components/NotFoundPage';
import { ToastProvider } from './context/ToastContext';
import { WebsiteToast } from './components/WebsiteToast';
import { SplashScreen } from './components/SplashScreen';
import { useDesktopSmoothScroll, forceScrollToTop } from './utils/useSmoothScroll';

type ViewMode = 'home' | 'cart' | 'checkout' | 'categories' | 'category_products' | 'product_details' | 'order_success' | 'font_showcase' | 'not_found';

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('home');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [currentOrderId, setCurrentOrderId] = useState<string | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [connectedAccount, setConnectedAccount] = useState<string | null>(null);

  // Activate buttery-smooth scroll on desktop — zero effect on mobile/touch
  useDesktopSmoothScroll();

  // Splash Screen State & Logic for site load and page-to-page view transitions
  const [isSplashScreenVisible, setIsSplashScreenVisible] = useState(true);
  const prevViewKeyRef = useRef<string | null>(null);

  // Initial site load splash screen
  useEffect(() => {
    forceScrollToTop();
    const timer = setTimeout(() => {
      setIsSplashScreenVisible(false);
    }, 500);
    return () => clearTimeout(timer);
  }, []);

  // Trigger splash screen ONLY when navigating between separate full page views (not home sections)
  useEffect(() => {
    const currentViewKey = `${viewMode}:${selectedProductId || ''}:${selectedCategoryId || ''}:${currentOrderId || ''}`;
    
    if (prevViewKeyRef.current === null) {
      prevViewKeyRef.current = currentViewKey;
      return;
    }

    if (prevViewKeyRef.current !== currentViewKey) {
      const prevViewMode = prevViewKeyRef.current.split(':')[0];
      prevViewKeyRef.current = currentViewKey;

      // DO NOT trigger splash screen if remaining on home page or jumping between home sections
      if (viewMode === 'home' && prevViewMode === 'home') {
        return;
      }

      setIsSplashScreenVisible(true);
      if (viewMode !== 'home') {
        forceScrollToTop();
      }
      const timer = setTimeout(() => {
        setIsSplashScreenVisible(false);
      }, 450);
      return () => clearTimeout(timer);
    }
  }, [viewMode, selectedProductId, selectedCategoryId, currentOrderId]);

  // Synchronize state from HTML5 History API URL Path (Pathname)
  const parseUrlRoute = () => {
    let hash = window.location.hash;
    let path = window.location.pathname.replace(/\/$/, '') || '/';

    // Handle legacy hash URLs gracefully by converting to clean pathnames
    if (hash) {
      if (hash === '#cart') path = '/cart';
      else if (hash === '#checkout') path = '/checkout';
      else if (hash === '#categories') path = '/products';
      else if (hash.startsWith('#category-')) path = '/category/' + hash.replace('#category-', '');
      else if (hash.startsWith('#product-')) path = '/product/' + hash.replace('#product-', '');
      else if (hash === '#fonts') path = '/fonts';
      window.history.replaceState(null, '', path);
    }

    if (path === '/' || path === '') {
      setViewMode('home');
      setSelectedProductId(null);
      setSelectedCategoryId(null);
      setCurrentOrderId(null);
    } else if (path === '/cart') {
      setViewMode('cart');
    } else if (path === '/checkout') {
      setViewMode('checkout');
    } else if (path === '/products' || path === '/categories') {
      setViewMode('categories');
    } else if (path.startsWith('/category/')) {
      const catId = decodeURIComponent(path.replace('/category/', ''));
      if (catId) {
        setSelectedCategoryId(catId);
        setViewMode('category_products');
      } else {
        setViewMode('not_found');
      }
    } else if (path.startsWith('/product/')) {
      const prodId = decodeURIComponent(path.replace('/product/', ''));
      if (prodId) {
        setSelectedProductId(prodId);
        setViewMode('product_details');
      } else {
        setViewMode('not_found');
      }
    } else if (path.startsWith('/order-success/')) {
      const orderId = decodeURIComponent(path.replace('/order-success/', ''));
      if (orderId) {
        setCurrentOrderId(orderId);
        setViewMode('order_success');
      } else {
        setViewMode('not_found');
      }
    } else if (path === '/fonts') {
      setViewMode('font_showcase');
    } else {
      setViewMode('not_found');
    }
  };

  useEffect(() => {
    parseUrlRoute();

    const handlePopState = () => {
      parseUrlRoute();
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  // Instant scroll to top on view changes (ONLY for non-home page transitions)
  useEffect(() => {
    if (viewMode !== 'home') {
      forceScrollToTop();
    }
  }, [viewMode, selectedProductId, selectedCategoryId, currentOrderId]);

  // Navigation helpers using HTML5 History API
  const navigateTo = (path: string, options?: { replace?: boolean }) => {
    if (options?.replace) {
      window.history.replaceState(null, '', path);
    } else {
      window.history.pushState(null, '', path);
    }
    parseUrlRoute();
  };

  const navigateToHome = () => navigateTo('/');
  const navigateToCart = () => navigateTo('/cart');
  const navigateToCheckout = () => navigateTo('/checkout');
  const navigateToCategories = () => navigateTo('/products');
  const navigateToCategoryProducts = (catId: string) => navigateTo(`/category/${encodeURIComponent(catId)}`);
  const navigateToProductDetails = (prodId: string) => navigateTo(`/product/${encodeURIComponent(prodId)}`);
  const navigateToOrderSuccess = (orderNumber: string) => navigateTo(`/order-success/${encodeURIComponent(orderNumber)}`, { replace: true });

  const handleConnect = (account: string) => {
    setConnectedAccount(account);
  };

  const handleDisconnect = () => {
    setConnectedAccount(null);
  };

  if (viewMode === 'font_showcase') {
    return <FontShowcase onBack={navigateToHome} />;
  }

  return (
    <ToastProvider>
      <WebsiteToast />
      <SplashScreen isVisible={isSplashScreenVisible} />
      <div dir="rtl" className="relative min-h-screen bg-[#131314] text-white selection:bg-[#d8f946] selection:text-black overflow-x-clip">
        {/* Ambient background — position:absolute, isolated from scroll compositing */}
        <BackgroundGlows />

        {/* Floating Rounded Navbar */}
        <Navbar
          onOpenWallet={navigateToCart}
          onOpenCart={navigateToCart}
          onOpenCategories={navigateToCategories}
          connectedAccount={connectedAccount}
          onNavigateHome={navigateToHome}
        />

        {/* Dynamic View Rendering */}
        <main className="relative z-10 flex flex-col w-full">
          {viewMode === 'cart' ? (
            <CartPage 
              onOrderCompleted={(orderId) => navigateToOrderSuccess(orderId)}
              onContinueShopping={navigateToCategories}
            />
          ) : viewMode === 'checkout' ? (
            <CartPage 
              initialStep={2}
              onOrderCompleted={(orderId) => navigateToOrderSuccess(orderId)}
              onContinueShopping={navigateToCategories}
            />
          ) : viewMode === 'categories' ? (
            <CategoriesPage
              onSelectCategory={(id) => navigateToCategoryProducts(id)}
              onBack={navigateToHome}
            />
          ) : viewMode === 'category_products' ? (
            <CategoryProductsPage
              categoryId={selectedCategoryId || ''}
              onSelectProduct={(id) => navigateToProductDetails(id)}
              onBack={navigateToCategories}
            />
          ) : viewMode === 'product_details' ? (
            <ProductDetailsPage
              productId={selectedProductId || ''}
              onBack={navigateToCategories}
              onOpenWallet={navigateToCheckout}
              onSelectProduct={(id) => navigateToProductDetails(id)}
            />
          ) : viewMode === 'order_success' ? (
            <OrderSuccessPage
              orderIdOrNumber={currentOrderId || ''}
              onNavigateHome={navigateToHome}
              onNavigateProducts={navigateToCategories}
            />
          ) : viewMode === 'not_found' ? (
            <NotFoundPage onBackToHome={navigateToHome} />
          ) : (
            /* Standard Home Page View */
            <>
              <Hero
                onGetStarted={navigateToCart}
                onLearnMore={navigateToCategories}
              />

              <BestSellersSection
                onBuyItem={navigateToCart}
                onExploreMore={navigateToCategories}
                onSelectProduct={navigateToProductDetails}
              />

              <CrossedMarqueeDivider />

              {/* Individual Dedicated 4-Product Grid Sections for Each Added Category */}
              <CategoryProductsSection
                onSelectCategory={(catId) => navigateToCategoryProducts(catId)}
                onSelectProduct={(prodId) => navigateToProductDetails(prodId)}
              />

              <TrendingSection 
                onSeeAll={navigateToCategories}
                onSelectProduct={(catId) => navigateToCategoryProducts(catId)}
              />

              <ArtistSection />
            </>
          )}

          {/* 100% Full-Width Edge-to-Edge Payment & E-Wallet Marquee Ribbon */}
          <Partners />

          {/* Footer & Contact Section */}
          <section 
            id="contact" 
            className="relative z-10 w-full py-6 sm:py-10 px-4 sm:px-6 lg:px-8 w-[min(100%-2rem,1440px)] mx-auto overflow-hidden scroll-mt-20 border-t border-white/5 mt-4"
          >
            <div 
              aria-hidden="true" 
              className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[90px] sm:text-[150px] md:text-[200px] lg:text-[260px] font-extrabold tracking-[0.15em] text-white/[0.022] uppercase"
            >
              CONTACT
            </div>

            <div className="relative z-10 w-full flex flex-col justify-between h-full">
              <Newsletter />
              <Footer />
            </div>
          </section>
        </main>

        <WalletModal
          isOpen={walletModalOpen}
          onClose={() => setWalletModalOpen(false)}
          connectedAccount={connectedAccount}
          onConnect={handleConnect}
          onDisconnect={handleDisconnect}
        />
      </div>
    </ToastProvider>
  );
}
