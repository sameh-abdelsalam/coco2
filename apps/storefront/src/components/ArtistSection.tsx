import React from 'react';
import { ArrowLeft, CheckCircle2, Award, Sparkles } from 'lucide-react';

export const ArtistSection: React.FC = () => {
  return (
    <section 
      id="about" 
      className="relative z-10 w-full py-6 sm:py-10 px-4 sm:px-6 lg:px-8 w-[min(100%-2rem,1440px)] mx-auto overflow-x-clip scroll-mt-20"
    >
      {/* Ambient Transparent Section Watermark behind blur */}
      <div 
        aria-hidden="true" 
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[90px] sm:text-[150px] md:text-[200px] lg:text-[250px] font-extrabold tracking-[0.14em] text-white/[0.022] uppercase"
      >
        ABOUT US
      </div>

      {/* 
        Sharp Edge Architectural Backdrop Panel (rounded-none)
      */}
      <div 
        className="absolute inset-x-0 inset-y-2 sm:inset-y-3 rounded-none bg-gradient-to-b from-[#19191d]/95 via-[#131316]/95 to-[#17171b]/95 backdrop-blur-2xl border-y border-white/[0.1] shadow-[0_25px_60px_rgba(0,0,0,0.85)] pointer-events-none -z-10"
      >
        {/* Glowing Top & Bottom Horizon Lines */}
        <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#d8f946] to-transparent opacity-90 shadow-[0_0_20px_#d8f946]" />
        <div className="absolute bottom-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#38bdf8] to-transparent opacity-90 shadow-[0_0_20px_#38bdf8]" />

        {/* Ambient Radials */}
        <div className="absolute top-10 right-10 w-60 h-60 rounded-full bg-[#d8f946]/10 blur-[80px]" />
        <div className="absolute bottom-10 left-10 w-60 h-60 rounded-full bg-[#38bdf8]/10 blur-[80px]" />
      </div>

      {/* Outer Arched Edge Glow Accents */}
      <div 
        className="absolute -top-1 inset-x-12 sm:inset-x-24 h-6 rounded-[100%] bg-gradient-to-r from-transparent via-[#d8f946]/20 to-transparent blur-md pointer-events-none -z-10" 
        aria-hidden="true" 
      />
      <div 
        className="absolute -bottom-1 inset-x-12 sm:inset-x-24 h-6 rounded-[100%] bg-gradient-to-r from-transparent via-[#38bdf8]/20 to-transparent blur-md pointer-events-none -z-10" 
        aria-hidden="true" 
      />

      <div className="w-full relative z-10 py-6 sm:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          
          {/* Brand Manifesto Column: من نحن */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            <span className="text-[#d8f946] text-xs font-semibold tracking-wider mb-2 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>من نحن • BigBoyz RC</span>
            </span>

            <h2 className="text-[32px] sm:text-[42px] font-extrabold text-white tracking-tight leading-[1.15]">
              عالم السيارات اللاسلكية <br />
              <span className="text-[#d8f946]">أداء وقوة وإثارة حقيقية</span>
            </h2>

            <p className="text-neutral-300 text-xs sm:text-sm leading-relaxed mt-4">
              في BigBoyz RC، نوفر لك أحدث وأقوى سيارات التحكم عن بعد (RC Cars) بمواصفات عالمية متطورة، تشمل سيارات الدريفت السريعة، سيارات الرالي 4x4، وشاحنات المانستر العملاقة مع توفير كافة قطع الغيار والدعم الفني والمعاينة قبل الدفع.
            </p>

            {/* Feature Bullets */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-6">
              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white/[0.03] border border-white/5">
                <CheckCircle2 className="w-4 h-4 text-[#d8f946] shrink-0" />
                <span className="text-xs font-medium text-white">سيارات بريميوم متينة</span>
              </div>
              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white/[0.03] border border-white/5">
                <CheckCircle2 className="w-4 h-4 text-[#d8f946] shrink-0" />
                <span className="text-xs font-medium text-white">سرعات عالية حتى 50 كم/س</span>
              </div>
              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white/[0.03] border border-white/5">
                <CheckCircle2 className="w-4 h-4 text-[#d8f946] shrink-0" />
                <span className="text-xs font-medium text-white">معاينة وتجربة قبل الدفع</span>
              </div>
              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white/[0.03] border border-white/5">
                <Award className="w-4 h-4 text-[#d8f946] shrink-0" />
                <span className="text-xs font-medium text-white">ضمان استبدال وسرعة توصيل</span>
              </div>
            </div>

            <div className="mt-7">
              <a 
                href="#contact"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#d8f946] hover:bg-[#c2e438] text-black font-extrabold text-xs sm:text-sm transition-all shadow-lg shadow-[#d8f946]/20 cursor-pointer transform hover:-translate-y-0.5"
              >
                <span>تواصل معانا مباشرة</span>
                <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
              </a>
            </div>
          </div>

          {/* 
            Single Image Column with:
            1) Giant Transparent Background Text
            2) Primary & Secondary Offset Dashed Border Lines at Rotated Angles
            3) High-end Dashed Image Frame
          */}
          <div className="lg:col-span-6 relative flex items-center justify-center p-4 sm:p-8 select-none">
            
            {/* Transparent Background Text behind Image */}
            <div 
              aria-hidden="true" 
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[70px] sm:text-[110px] lg:text-[130px] font-black tracking-tighter text-white/[0.035] uppercase rotate-[-6deg]"
            >
              BIGBOYZ RC
            </div>

            {/* Main Wrapper with Stacked Rotated Dashed Borders */}
            <div className="relative w-full max-w-[420px] aspect-[4/5] z-10">
              
              {/* Layer 3 (Deepest Offset Dashed Border - Rotated Cyan Accent) */}
              <div className="absolute inset-0 translate-x-5 translate-y-5 rounded-3xl border-2 border-dashed border-[#38bdf8]/40 rotate-6 pointer-events-none transition-transform duration-500 group-hover:rotate-12" />

              {/* Layer 2 (Middle Offset Dashed Border - Rotated Lime Accent) */}
              <div className="absolute inset-0 -translate-x-4 -translate-y-3 rounded-3xl border-2 border-dashed border-[#d8f946]/70 -rotate-4 pointer-events-none transition-transform duration-500 group-hover:-rotate-6" />

              {/* Layer 1 (Primary Image Box with Dashed Border) */}
              <div className="relative w-full h-full rounded-3xl overflow-hidden border-2 border-dashed border-[#d8f946] bg-[#101012] shadow-2xl shadow-black/80 group">
                <img
                  src="/images/489415892_17951294966952595_4830051359173161620_n.jpg"
                  alt="من نحن • BigBoyz RC"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain p-2 transition-transform duration-700 ease-out group-hover:scale-105"
                />

                {/* Smooth Dark Gradient Bottom Overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />

                {/* Floating Glass Pill Badge over Image */}
                <div className="absolute bottom-4 inset-x-4 p-3 rounded-2xl bg-black/60 backdrop-blur-md border border-white/10 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#d8f946]" />
                    <span className="text-white text-xs font-bold">سيارات لاسلكية بريميوم 🏎️</span>
                  </div>
                  <span className="text-[#d8f946] text-xs font-extrabold tracking-wider">
                    BIGBOYZ RC • 2026
                  </span>
                </div>
              </div>

            </div>

          </div>

        </div>
      </div>
    </section>
  );
};
