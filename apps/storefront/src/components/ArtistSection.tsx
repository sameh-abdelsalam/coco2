import React from 'react';
import { Store } from 'lucide-react';
import { storeConfig } from '../koko/store-data';

/**
 * "من نحن": the store's own description from its settings (owner's review F-13: never a demo
 * store's text). Hidden when the merchant has not written one.
 */
export const ArtistSection: React.FC = () => {
  const store = storeConfig()?.store;
  const bio = store?.bio?.trim();
  if (!store || !bio) return null;
  return (
    <section id="about" className="relative z-10 w-[min(100%-2rem,1440px)] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 scroll-mt-20">
      <div className="rounded-3xl border border-white/10 bg-[#18181b] p-6 sm:p-10 flex flex-col sm:flex-row items-center sm:items-start gap-6 text-center sm:text-right">
        {store.logo ? (
          <img src={store.logo} alt={store.name} className="w-24 h-24 rounded-2xl object-contain bg-white/5 shrink-0" loading="lazy" />
        ) : (
          <span className="w-24 h-24 rounded-2xl bg-[#d8f946]/10 border border-[#d8f946]/30 flex items-center justify-center shrink-0">
            <Store className="w-10 h-10 text-[#d8f946]" />
          </span>
        )}
        <div className="space-y-3">
          <span className="inline-block px-3 py-1 rounded-full bg-[#d8f946]/10 border border-[#d8f946]/30 text-[#d8f946] text-xs">من نحن</span>
          <h2 className="text-2xl sm:text-3xl text-white">{store.name}</h2>
          <p className="text-neutral-300 text-sm sm:text-base leading-relaxed whitespace-pre-line">{bio}</p>
        </div>
      </div>
    </section>
  );
};
