import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Store } from 'lucide-react';
import { findStore, hasStoreKey, CocoError } from '../coco/client';
import { bySlug, onOwnDomain, routePath, storeSlug } from '../coco/paths';
import { loadStoreData, storeConfig } from '../coco/store-data';
import { restoreCart } from '../services/cartService';
import { captureAttribution } from '../coco/attribution';
import { initTracking } from '../coco/tracking';
import { SplashScreen } from './SplashScreen';

/** The store draws with its font, so no line moves when it arrives; a slow font never holds it for long. */
const font = () =>
  Promise.race([Promise.allSettled([400, 500].map((w) => document.fonts.load(`${w} 16px "Thmanyah Sans"`, 'كوكو 0123'))), new Promise((done) => window.setTimeout(done, 1500))]);

type State = { kind: 'loading' } | { kind: 'ready' } | { kind: 'missing' } | { kind: 'closed'; name: string } | { kind: 'paused' } | { kind: 'error'; message: string };

/**
 * Finds the store (its own domain, its link name in the address, or the build's fixed key), then loads its
 * settings, catalog and the visitor's cart before the pages render.
 */
export const StoreLoader: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<State>({ kind: 'loading' });

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    const fontIn = font();
    try {
      if (onOwnDomain) {
        // The merchant's own domain: the store is the one this host is connected to.
        await findStore(window.location.hostname, true);
      } else if (bySlug) {
        if (!storeSlug) return setState({ kind: 'missing' });
        await findStore(storeSlug);
      } else if (!hasStoreKey()) {
        return setState({ kind: 'error', message: 'مفتاح المتجر غير مضبوط في إعدادات النشر.' });
      }
      captureAttribution();
      await loadStoreData(window.location.hash ? undefined : routePath());
      initTracking(storeConfig()?.tracking);
      const store = storeConfig()?.store;
      if (store && !store.active) return setState({ kind: 'closed', name: store.name });
      await Promise.all([restoreCart(), fontIn]);
      setState({ kind: 'ready' });
    } catch (err) {
      if (err instanceof CocoError && err.status === 404) return setState({ kind: 'missing' });
      // The store's subscription ended (owner 2026-12-11): stopped, not gone.
      if (err instanceof CocoError && err.code === 'store_paused') return setState({ kind: 'paused' });
      setState({ kind: 'error', message: err instanceof Error ? err.message : 'تعذر تحميل المتجر.' });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (state.kind === 'ready') return <>{children}</>;
  if (state.kind === 'loading') return <SplashScreen isVisible />;

  const content =
    state.kind === 'missing'
      ? { icon: <Store className="w-8 h-8 text-[#d8f946]" />, title: 'هذا المتجر غير موجود', text: 'تأكد من رابط المتجر.' }
      : state.kind === 'paused'
        ? { icon: <Store className="w-8 h-8 text-[#d8f946]" />, title: 'المتجر متوقف مؤقتًا', text: 'يمكن الطلب من المتجر مرة أخرى قريبًا.' }
        : state.kind === 'closed'
          ? { icon: <Store className="w-8 h-8 text-[#d8f946]" />, title: `${state.name} غير متاح حاليًا`, text: 'المتجر لا يستقبل زيارات أو طلبات الآن، حاول لاحقًا.' }
          : { icon: <AlertTriangle className="w-8 h-8 text-[#d8f946]" />, title: 'تعذر فتح المتجر الآن', text: state.message };

  return (
    <div dir="rtl" className="min-h-screen bg-[#131314] text-white flex flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="w-16 h-16 rounded-full bg-[#d8f946]/10 border border-[#d8f946]/30 flex items-center justify-center">{content.icon}</div>
      <h1 className="text-xl sm:text-2xl font-extrabold">{content.title}</h1>
      <p className="text-xs sm:text-sm text-neutral-400 max-w-sm">{content.text}</p>
      {state.kind === 'error' && (
        <button
          type="button"
          onClick={load}
          className="px-6 py-2.5 rounded-full bg-[#d8f946] text-black font-bold text-xs sm:text-sm hover:bg-[#c2e438] transition-colors cursor-pointer"
        >
          إعادة المحاولة
        </button>
      )}
    </div>
  );
};
