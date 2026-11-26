import React, { useEffect, useState } from 'react';
import { Sparkles, Loader2 } from 'lucide-react';
import { getLiveStoreSettings } from '../services/settingsService';

interface SplashScreenProps {
  isVisible: boolean;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ isVisible }) => {
  const [shouldRender, setShouldRender] = useState(isVisible);
  const [storeSettings] = useState(() => getLiveStoreSettings());

  useEffect(() => {
    if (isVisible) {
      setShouldRender(true);
    } else {
      const timer = setTimeout(() => {
        setShouldRender(false);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [isVisible]);

  if (!shouldRender) return null;

  return (
    <div
      dir="rtl"
      className={`fixed inset-0 z-[100] bg-[#131314] flex flex-col items-center justify-center p-6 transition-opacity duration-300 pointer-events-none select-none ${
        isVisible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Background Ambient Glow */}
      <div className="absolute w-72 h-72 bg-[#d8f946]/10 rounded-full blur-3xl pointer-events-none" />

      {/* Animated Brand Name & Tagline */}
      <div className="relative z-10 flex flex-col items-center gap-2.5 text-center">
        {/* Animated Brand Title */}
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight animate-in fade-in slide-in-from-bottom-4 duration-500 ease-out">
          {storeSettings.brandName || 'إيچي أوردر'}
        </h1>

        {/* Animated Subtitle / Tagline */}
        <p className="text-xs sm:text-sm text-neutral-400 font-medium max-w-sm animate-in fade-in slide-in-from-bottom-2 duration-700 ease-out fill-mode-backwards delay-100">
          {storeSettings.brandTagline || 'أزياء وستريت وير بخامات قطن مصري 100%'}
        </p>

        {/* Animated Bouncing Lime Dots Loader */}
        <div className="mt-5 flex items-center justify-center gap-2 animate-in fade-in duration-700 fill-mode-backwards delay-200">
          <span className="w-2.5 h-2.5 rounded-full bg-[#d8f946] animate-bounce [animation-delay:-0.3s]" />
          <span className="w-2.5 h-2.5 rounded-full bg-[#d8f946] animate-bounce [animation-delay:-0.15s]" />
          <span className="w-2.5 h-2.5 rounded-full bg-[#d8f946] animate-bounce" />
        </div>
      </div>
    </div>
  );
};
