/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { track } from './coco/tracking';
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
import { LandingPage } from './components/LandingPage';
import { FullThemePage, type ThemePage } from './components/FullThemePage';
import { useFullTheme } from './coco/full-theme';
import { ProductDetailsPage } from './components/product/ProductDetailsPage';
import { CartPage } from './components/cart/CartPage';
import { CategoriesPage } from './components/CategoriesPage';
import { CategoryProductsPage } from './components/CategoryProductsPage';
import { OrderPage } from './components/order/OrderPage';
import { NotFoundPage } from './components/NotFoundPage';
import { ToastProvider } from './context/ToastContext';
import { WebsiteToast } from './components/WebsiteToast';
import { SplashScreen } from './components/SplashScreen';
import { useDesktopSmoothScroll, forceScrollToTop } from './utils/useSmoothScroll';
import { appPath, routePath } from './coco/paths';
import { storePageTitle, type StoreView } from './coco/page-title';
import { applyPageSeo } from './coco/seo';
import { followStoreData, useStoreVersion } from './coco/store-data';
import { refreshCart } from './services/cartService';

type ViewMode = StoreView;

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('home');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [currentOrderId, setCurrentOrderId] = useState<string | null>(null);
  const [landingSlug, setLandingSlug] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  // The store's full theme (owner, 2026-12-09): null while unknown, false shows the built-in design.
  const [fullTheme, setBuiltIn] = useFullTheme();

  // The merchant's changes show by themselves, on whatever page is open.
  const storeVersion = useStoreVersion();
  useEffect(() => followStoreData(refreshCart), []);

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
  // A malformed percent escape in the address must land on the unknown-record path, not crash routing.
  const decodeSegment = (value: string) => {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  };

  const seenPage = useRef('');
  const parseUrlRoute = () => {
    let hash = window.location.hash;
    let path = routePath();

    // Handle legacy hash URLs gracefully by converting to clean pathnames
    if (hash) {
      if (hash === '#cart') path = '/cart';
      else if (hash === '#checkout') path = '/checkout';
      else if (hash === '#categories') path = '/products';
      else if (hash.startsWith('#category-')) path = '/category/' + hash.replace('#category-', '');
      else if (hash.startsWith('#product-')) path = '/product/' + hash.replace('#product-', '');
      else if (hash === '#fonts') path = '/fonts';
      // The query stays: it may carry the ad source or a cart recovery token.
      window.history.replaceState(window.history.state, '', appPath(path) + window.location.search);
    }
    // The cart's steps move back and forward on one address: that is one page seen, not several.
    const page = window.location.pathname + window.location.search;
    if (page !== seenPage.current) track('PageView');
    seenPage.current = page;

    if (path === '/' || path === '') {
      setViewMode('home');
      setSelectedProductId(null);
      setSelectedCategoryId(null);
      setCurrentOrderId(null);
    } else if (path === '/cart') {
      setViewMode('cart');
    } else if (path === '/checkout') {
      setViewMode('checkout');
    } else if (path === '/search') {
      setSearchQuery(new URLSearchParams(window.location.search).get('q') || '');
      setViewMode('search');
    } else if (path === '/products' || path === '/categories') {
      setViewMode('categories');
    } else if (path.startsWith('/category/')) {
      const catId = decodeSegment(path.replace('/category/', ''));
      if (catId) {
        setSelectedCategoryId(catId);
        setViewMode('category_products');
      } else {
        setViewMode('not_found');
      }
    } else if (path.startsWith('/product/')) {
      const prodId = decodeSegment(path.replace('/product/', ''));
      if (prodId) {
        setSelectedProductId(prodId);
        setViewMode('product_details');
      } else {
        setViewMode('not_found');
      }
    } else if (path === '/track') {
      setCurrentOrderId('');
      setViewMode('order_success');
    } else if (path.startsWith('/order-success/')) {
      const orderId = decodeSegment(path.replace('/order-success/', ''));
      if (orderId) {
        setCurrentOrderId(orderId);
        setViewMode('order_success');
      } else {
        setViewMode('not_found');
      }
    } else if (/^\/[a-z0-9][a-z0-9-]{0,62}\/?$/.test(path)) {
      // Any other one-part address is a landing page (<store>/<slug>); an unknown one shows not found.
      setLandingSlug(path.split('/').filter(Boolean)[0]);
      setViewMode('landing');
    } else {
      setViewMode('not_found');
    }
  };

  // Opened at a home section from another page's footer link: scroll there once the home is drawn.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (viewMode !== 'home' || !id) return;
    const t = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    return () => window.clearTimeout(t);
  }, [viewMode]);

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

  // The browser tab names the open page and the store.
  useEffect(() => {
    document.title = storePageTitle(viewMode, selectedProductId, selectedCategoryId, currentOrderId);
    // Description, canonical address, link preview and structured data for search engines.
    applyPageSeo(viewMode, selectedProductId, selectedCategoryId, window.location.origin + appPath('/'));
  }, [viewMode, selectedProductId, selectedCategoryId, currentOrderId, storeVersion]);

  // Instant scroll to top on view changes (ONLY for non-home page transitions)
  useEffect(() => {
    if (viewMode !== 'home') {
      forceScrollToTop();
    }
  }, [viewMode, selectedProductId, selectedCategoryId, currentOrderId]);

  // Navigation helpers using HTML5 History API
  const navigateTo = (path: string, options?: { replace?: boolean }) => {
    if (options?.replace) {
      // The query stays: it may carry the ad source or a cart recovery token.
      window.history.replaceState(null, '', appPath(path) + window.location.search);
    } else {
      window.history.pushState(null, '', appPath(path));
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

  // The full theme draws every page itself (layout, header and footer included); landing and own
  // pages come already inside its layout from the server.
  if (fullTheme === null) return <SplashScreen isVisible />;
  if (fullTheme) {
    const THEME_PAGES: Partial<Record<ViewMode, ThemePage>> = {
      home: 'home',
      cart: 'cart',
      checkout: 'checkout',
      categories: 'products',
      category_products: 'category',
      product_details: 'product',
      order_success: 'track',
      search: 'search',
    };
    const refId = viewMode === 'product_details' ? selectedProductId : viewMode === 'category_products' ? selectedCategoryId : '';
    return (
      <ToastProvider>
        <WebsiteToast />
        <div data-coco-store data-coco-page={viewMode}>
          {viewMode === 'landing' ? (
            <LandingPage
              key={landingSlug}
              slug={landingSlug}
              onGoHome={navigateToHome}
              onSelectProduct={navigateToProductDetails}
              onOpenCart={navigateToCart}
              onOrderCompleted={(orderId) => navigateToOrderSuccess(orderId)}
            />
          ) : (
            <FullThemePage
              key={`${viewMode}:${refId || ''}:${searchQuery}`}
              page={THEME_PAGES[viewMode] || 'not_found'}
              refId={refId || ''}
              query={searchQuery}
              orderNumber={currentOrderId || ''}
              onBuiltIn={setBuiltIn}
              navigateTo={navigateTo}
              onSelectProduct={navigateToProductDetails}
              onOpenCart={navigateToCart}
              onOrderCompleted={(orderId) => navigateToOrderSuccess(orderId)}
            />
          )}
        </div>
      </ToastProvider>
    );
  }

  return (
    <ToastProvider>
      <WebsiteToast />
      <SplashScreen isVisible={isSplashScreenVisible} />
      <div
        dir="rtl"
        data-coco-store
        data-coco-page={viewMode}
        className="relative min-h-screen bg-[#131314] text-white selection:bg-[#d8f946] selection:text-black overflow-x-clip"
      >
        {/* Ambient background — position:absolute, isolated from scroll compositing */}
        <BackgroundGlows />

        {/* Floating Rounded Navbar */}
        <div data-coco-part="header">
          <Navbar onOpenCart={navigateToCart} onNavigateHome={navigateToHome} />
        </div>

        {/* Dynamic View Rendering */}
        <main data-coco-part="main" className="relative z-10 flex flex-col w-full">
          {viewMode === 'cart' ? (
            <CartPage
              key="cart"
              onOrderCompleted={(orderId) => navigateToOrderSuccess(orderId)}
              onContinueShopping={navigateToCategories}
              onSelectProduct={navigateToProductDetails}
            />
          ) : viewMode === 'checkout' ? (
            <CartPage
              key="checkout"
              initialStep={2}
              onOrderCompleted={(orderId) => navigateToOrderSuccess(orderId)}
              onContinueShopping={navigateToCategories}
              onSelectProduct={navigateToProductDetails}
            />
          ) : viewMode === 'search' ? (
            // The built-in design has no search page of its own: results are the all-products
            // page filtered by the words (a full theme draws its own search page above).
            <CategoryProductsPage key={`search:${searchQuery}`} categoryId="all" onSelectProduct={(id) => navigateToProductDetails(id)} onBackToCategories={navigateToCategories} />
          ) : viewMode === 'categories' ? (
            <CategoriesPage onSelectCategory={(id) => navigateToCategoryProducts(id)} onBack={navigateToHome} />
          ) : viewMode === 'category_products' ? (
            <>
              <CategoryProductsPage
                key={(selectedCategoryId || '') + window.location.search}
                categoryId={selectedCategoryId || ''}
                onSelectProduct={(id) => navigateToProductDetails(id)}
                onBackToCategories={navigateToCategories}
              />
            </>
          ) : viewMode === 'product_details' ? (
            <>
              <ProductDetailsPage
                productId={selectedProductId || ''}
                onBack={navigateToCategories}
                onOpenWallet={navigateToCheckout}
                onSelectProduct={(id) => navigateToProductDetails(id)}
              />
            </>
          ) : viewMode === 'order_success' ? (
            <OrderPage key={currentOrderId || 'track'} orderNumber={currentOrderId || ''} onNavigateHome={navigateToHome} onNavigateProducts={navigateToCategories} />
          ) : viewMode === 'landing' ? (
            <LandingPage
              key={landingSlug}
              slug={landingSlug}
              onGoHome={navigateToHome}
              onSelectProduct={navigateToProductDetails}
              onOpenCart={navigateToCart}
              onOrderCompleted={(orderId) => navigateToOrderSuccess(orderId)}
            />
          ) : viewMode === 'not_found' ? (
            <NotFoundPage onGoHome={navigateToHome} />
          ) : (
            /* The built-in home (locked: no design is drawn over it, owner 2026-12-09) */
            <>
              <div data-coco-block="hero">
                <Hero onGetStarted={navigateToCategories} onLearnMore={navigateToCategories} />
              </div>

              <div data-coco-block="best-sellers">
                <BestSellersSection onBuyItem={navigateToCart} onExploreMore={navigateToCategories} onSelectProduct={navigateToProductDetails} />
              </div>

              <div data-coco-block="marquee">
                <CrossedMarqueeDivider />
              </div>

              <div data-coco-block="category-products">
                <CategoryProductsSection onSelectCategory={(catId) => navigateToCategoryProducts(catId)} onSelectProduct={(prodId) => navigateToProductDetails(prodId)} />
              </div>

              <div data-coco-block="trending">
                <TrendingSection onSeeAll={navigateToCategories} onSelectProduct={(catId) => navigateToCategoryProducts(catId)} />
              </div>

              <div data-coco-block="artist">
                <ArtistSection />
              </div>
            </>
          )}

          {/* 100% Full-Width Edge-to-Edge Payment & E-Wallet Marquee Ribbon */}
          <div data-coco-block="partners">
            <Partners />
          </div>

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
              <div data-coco-part="footer">
                <Footer />
              </div>
            </div>
          </section>
        </main>
      </div>
    </ToastProvider>
  );
}
