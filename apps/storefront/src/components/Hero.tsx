import React from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { HeroNftGallery } from './HeroNftGallery';
import { MarqueeBanner } from './MarqueeBanner';
import { storeConfig } from '../koko/store-data';

interface HeroProps {
  onGetStarted: () => void;
  onLearnMore: () => void;
}

export const Hero: React.FC<HeroProps> = ({ onGetStarted, onLearnMore }) => {
  const store: { name: string; bio?: string; announcement?: string } = storeConfig()?.store ?? { name: '' };
  return (
    <section 
      id="hero" 
      className="relative z-20 w-full min-h-[clamp(640px,98vh,1080px)] flex flex-col justify-between overflow-hidden pt-2 sm:pt-4"
    >
      {/* LAYER 1: MOBILE & TABLET BACKGROUND GALLERY (< 1024px) */}
      <div 
        className="absolute inset-0 z-0 lg:hidden overflow-hidden pointer-events-none select-none"
        aria-hidden="true"
      >
        <HeroNftGallery isBackgroundMode={true} />
      </div>

      {/* LAYER 2: MOBILE & TABLET LIGHT GRADIENT OVERLAY (< 1024px) */}
      <div 
        className="absolute inset-0 z-10 lg:hidden bg-gradient-to-t from-[#121214] via-[#121214]/85 to-[#121214]/45 pointer-events-none" 
        aria-hidden="true" 
      />

      {/* Ambient Transparent Section Watermark behind blur */}
      <div 
        aria-hidden="true" 
        className="absolute top-[40%] left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[min(15vw,220px)] font-extrabold tracking-[0.15em] text-white/[0.025] uppercase"
      >
        {store.name}
      </div>

      {/* LAYER 3: CONTENT AREA (Right Copy on Desktop, Centered on Mobile/Tablet) */}
      <div className="relative z-20 w-[min(100%-2rem,1440px)] mx-auto pt-14 sm:pt-26 lg:pt-16 pb-4 sm:pb-6 flex-1 flex items-center lg:items-stretch px-4 sm:px-6 lg:px-8">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-4 xl:gap-6 items-center lg:items-stretch">
          
          {/* Content Column: Text, Badge, Description, CTAs */}
          <div className="lg:col-span-5 xl:col-span-5 z-20 relative pointer-events-auto flex flex-col justify-center items-center text-center lg:items-start lg:text-right">
            
            {/* Top Eyebrow Badge */}
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#d8f946]/10 border border-[#d8f946]/30 text-[#d8f946] text-[13px] sm:text-xs font-semibold mb-3.5 shadow-xs">
              <Sparkles className="w-3.5 h-3.5 text-[#d8f946]" />
              <span>{store.announcement || 'تسوّق أونلاين'}</span>
            </div>

            {/* Title strictly on 2 lines with a subtle gap */}
            <h1 className="text-[32px] sm:text-[38px] lg:text-[48px] font-extrabold text-white tracking-tight leading-[1.25]">
              <span className="block mb-1 sm:mb-1.5">أهلًا بك في</span>
              <span className="block text-[#d8f946]">{store.name}</span>
            </h1>

            {/* Formatted description on 2 lines with space between */}
            <p className="text-neutral-200 lg:text-neutral-300 text-[13px] sm:text-[14px] md:text-[15px] leading-normal max-w-[420px] lg:max-w-[380px] mt-3.5 mb-5 font-medium">
              <span className="block">{store.bio || store.announcement || 'تصفّح المنتجات واطلبها، ويصلك الطلب إلى باب بيتك.'}</span>
            </p>

            <div className="flex items-center justify-center lg:justify-start gap-3 sm:gap-4 flex-wrap w-full sm:w-auto">
              {/* Primary Lime Button */}
              <button
                type="button"
                id="hero-get-started-btn"
                onClick={onGetStarted}
                className="px-7 py-3 rounded-full bg-gradient-to-r from-[#d8f946] to-[#92ea5a] hover:from-[#e1ff54] hover:to-[#9ef267] text-neutral-950 font-extrabold text-[13px] sm:text-[14px] tracking-wide shadow-[0_4px_20px_rgba(216,249,70,0.25)] hover:scale-[1.03] active:scale-95 transition-all cursor-pointer"
              >
                تسوّق الآن
              </button>

              {/* Secondary Link with Arrow */}
              <button
                type="button"
                id="hero-learn-more-btn"
                onClick={onLearnMore}
                className="px-5 py-3 rounded-full bg-white/10 backdrop-blur-md border border-white/15 hover:border-white/30 text-white hover:text-[#d8f946] text-[13px] sm:text-[14px] font-bold inline-flex items-center gap-2 group transition-all cursor-pointer"
              >
                <span>اكتشف الفئات</span>
                <ArrowRight className="w-4 h-4 text-white group-hover:text-[#d8f946] group-hover:-translate-x-1 transition-all rtl:rotate-180" />
              </button>
            </div>
          </div>

          {/* Desktop Left Column: Starts AT VERY TOP of website (top-0) & Ends AT VERY BOTTOM under Marquee Banner (bottom-0) */}
          <div 
            dir="ltr"
            className="hidden lg:flex lg:col-span-7 xl:col-span-7 absolute top-0 bottom-0 left-0 right-auto w-[55%] xl:w-[54%] z-10 justify-start items-stretch h-full overflow-hidden pointer-events-none"
          >
            <div className="relative w-full max-w-[660px] xl:max-w-[720px] h-full flex flex-col justify-start items-start pointer-events-auto">
              <HeroNftGallery />
            </div>
          </div>

        </div>
      </div>

      {/* Marquee Banner shifted higher upwards on Desktop without changing any element sizes */}
      <div className="relative z-30 w-full shrink-0 -mt-6 sm:-mt-8 lg:-mt-20 xl:-mt-24 pointer-events-auto [isolation:isolate]">
        <MarqueeBanner />
      </div>
    </section>
  );
};
