import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { hasStoreKey } from '../koko/client';
import { loadStoreData } from '../koko/store-data';
import { restoreCart } from '../services/cartService';
import { SplashScreen } from './SplashScreen';

/** Loads the store's settings, catalog and the visitor's cart before the pages render. */
export const StoreLoader: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const load = useCallback(() => {
    if (!hasStoreKey()) {
      setMessage('مفتاح المتجر غير مضبوط في إعدادات النشر.');
      setState('error');
      return;
    }
    setState('loading');
    Promise.all([loadStoreData(), restoreCart()])
      .then(() => setState('ready'))
      .catch((err) => {
        setMessage(err instanceof Error ? err.message : 'تعذر تحميل المتجر.');
        setState('error');
      });
  }, []);

  useEffect(load, [load]);

  if (state === 'ready') return <>{children}</>;
  if (state === 'loading') return <SplashScreen isVisible />;

  return (
    <div dir="rtl" className="min-h-screen bg-[#131314] text-white flex flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="w-16 h-16 rounded-full bg-[#d8f946]/10 border border-[#d8f946]/30 flex items-center justify-center">
        <AlertTriangle className="w-8 h-8 text-[#d8f946]" />
      </div>
      <h1 className="text-xl sm:text-2xl font-extrabold">تعذر فتح المتجر الآن</h1>
      <p className="text-xs sm:text-sm text-neutral-400 max-w-sm">{message}</p>
      <button
        onClick={load}
        className="px-6 py-2.5 rounded-full bg-[#d8f946] text-black font-bold text-xs sm:text-sm hover:bg-[#c2e438] transition-colors cursor-pointer"
      >
        إعادة المحاولة
      </button>
    </div>
  );
};
