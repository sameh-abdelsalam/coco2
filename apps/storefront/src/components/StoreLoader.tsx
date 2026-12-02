import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Store } from 'lucide-react';
import { findStore, hasStoreKey, KokoError } from '../koko/client';
import { bySlug, onOwnDomain, storeSlug } from '../koko/paths';
import { loadStoreData, storeConfig } from '../koko/store-data';
import { restoreCart } from '../services/cartService';
import { captureAttribution } from '../koko/attribution';
import { initTracking } from '../koko/tracking';
import { SplashScreen } from './SplashScreen';

type State =
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'missing' }
  | { kind: 'closed'; name: string }
  | { kind: 'error'; message: string };

/**
 * Finds the store (its own domain, its link name in the address, or the build's fixed key), then loads its
 * settings, catalog and the visitor's cart before the pages render.
 */
export const StoreLoader: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<State>({ kind: 'loading' });

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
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
      await loadStoreData();
      initTracking(storeConfig()?.tracking);
      const store = storeConfig()?.store;
      if (store && !store.active) return setState({ kind: 'closed', name: store.name });
      await restoreCart();
      setState({ kind: 'ready' });
    } catch (err) {
      if (err instanceof KokoError && err.status === 404) return setState({ kind: 'missing' });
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
      : state.kind === 'closed'
      ? { icon: <Store className="w-8 h-8 text-[#d8f946]" />, title: `${state.name} غير متاح حاليًا`, text: 'المتجر لا يستقبل زيارات أو طلبات الآن، حاول لاحقًا.' }
      : { icon: <AlertTriangle className="w-8 h-8 text-[#d8f946]" />, title: 'تعذر فتح المتجر الآن', text: state.message };

  return (
    <div dir="rtl" className="min-h-screen bg-[#131314] text-white flex flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="w-16 h-16 rounded-full bg-[#d8f946]/10 border border-[#d8f946]/30 flex items-center justify-center">
        {content.icon}
      </div>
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
