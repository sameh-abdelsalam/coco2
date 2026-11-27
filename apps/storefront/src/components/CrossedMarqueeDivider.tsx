import React from 'react';

const ITEMS_TOP = [
  'أقوى سيارات التحكم عن بعد اللاسلكية',
  'سيارات دريفت بمحركات عالية العزم',
  'سيارات رالي 4x4 لتخطي الرمال والصخور',
  'شاحنات مانستر عملاقة بإطارات عريضة',
  'معاينة وتجربة الشحنة قبل الاستلام',
  'ريموت كونترول 2.4GHz بدقة تحكم متناهية',
  'بطاريات قابلة للشحن وشاحن سريع مرفق',
  'قطع غيار وصيانة دورية متوفرة',
  'ضمان استبدال وسرعة توصيل 24 ساعة',
  'BigBoyz RC • إثارة بدون حدود',
];

const ITEMS_BOTTOM = [
  'تصفح كافة الفئات والموديلات العصرية',
  'سيارات الدريفت السريعة 4WD',
  'باجي الطين والراليات الصحراوية',
  'شاحنات مانستر بمساعدات هيدروليك',
  'سرعات تصل إلى 50 كم/ساعة',
  'هياكل ألومنيوم وABS مقاومة للصدمات',
  'أفضل عروض وتخفيضات سيارات اللاسلكي',
  'خدمة عملاء ودعم فني متواصل',
  'تغليف آمن وتوصيل لجميع المحافظات',
  'BigBoyz RC • خيار المحترفين والهواة',
];

export const CrossedMarqueeDivider: React.FC = () => {
  return (
    <div 
      id="crossed-marquee-divider"
      className="relative z-30 w-full py-6 sm:py-10 select-none my-2 sm:my-4 pointer-events-none overflow-x-clip"
    >
      {/* Seamless Soft Ambient Glow (-z-10) */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-[1000px] h-[260px] bg-gradient-to-r from-transparent via-[#d8f946]/[0.06] to-transparent blur-[120px] pointer-events-none -z-10" />

      {/* TOPMOST Foreground Ribbons Container - COMPLETELY UNCLIPPED VERTICALLY */}
      <div className="relative w-full h-32 sm:h-44 flex items-center justify-center pointer-events-auto z-40 overflow-visible">
        
        {/* Ribbon 1: Neon Lime Ribbon */}
        <div 
          dir="ltr"
          className="absolute inset-x-[-15%] z-40 -rotate-[4.5deg] sm:-rotate-[5.5deg] bg-[#d8f946] text-black py-2.5 sm:py-3.5 border-y-2 border-black/90 shadow-[0_20px_45px_rgba(0,0,0,0.95)] overflow-hidden flex whitespace-nowrap"
        >
          <div className="flex w-max shrink-0 animate-marquee-flow">
            {/* Block A */}
            <div className="flex shrink-0 items-center">
              {ITEMS_TOP.map((text, idx) => (
                <div key={`top-a-${idx}`} className="flex items-center shrink-0">
                  <span className="text-xs sm:text-[13px] md:text-sm font-extrabold tracking-wider uppercase whitespace-nowrap px-1.5 text-black">
                    {text}
                  </span>
                  <span 
                    className="mx-3.5 sm:mx-5 w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-black text-[#d8f946] font-black text-[9px] sm:text-[10px] flex items-center justify-center shrink-0 shadow-xs"
                    aria-hidden="true"
                  >
                    ★
                  </span>
                </div>
              ))}
            </div>

            {/* Block B (Identical clone) */}
            <div className="flex shrink-0 items-center" aria-hidden="true">
              {ITEMS_TOP.map((text, idx) => (
                <div key={`top-b-${idx}`} className="flex items-center shrink-0">
                  <span className="text-xs sm:text-[13px] md:text-sm font-extrabold tracking-wider uppercase whitespace-nowrap px-1.5 text-black">
                    {text}
                  </span>
                  <span 
                    className="mx-3.5 sm:mx-5 w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-black text-[#d8f946] font-black text-[9px] sm:text-[10px] flex items-center justify-center shrink-0 shadow-xs"
                    aria-hidden="true"
                  >
                    ★
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Ribbon 2: Dark Ribbon (TOPMOST layer z-50 with neon border) */}
        <div 
          dir="ltr"
          className="absolute inset-x-[-15%] z-50 rotate-[4.5deg] sm:rotate-[5.5deg] bg-[#161618] text-white py-2.5 sm:py-3.5 border-y-2 border-[#d8f946]/90 shadow-[0_20px_50px_rgba(0,0,0,0.98),0_0_25px_rgba(216,249,70,0.25)] overflow-hidden flex whitespace-nowrap"
        >
          <div className="flex w-max shrink-0 animate-marquee-flow-reverse">
            {/* Block A */}
            <div className="flex shrink-0 items-center">
              {ITEMS_BOTTOM.map((text, idx) => (
                <div key={`btm-a-${idx}`} className="flex items-center shrink-0">
                  <span className="text-xs sm:text-[13px] md:text-sm font-extrabold tracking-wider uppercase text-white whitespace-nowrap px-1.5">
                    {text}
                  </span>
                  <span 
                    className="mx-3.5 sm:mx-5 w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-[#d8f946] text-black font-black text-[9px] sm:text-[10px] flex items-center justify-center shrink-0 shadow-xs"
                    aria-hidden="true"
                  >
                    ✦
                  </span>
                </div>
              ))}
            </div>

            {/* Block B (Identical clone) */}
            <div className="flex shrink-0 items-center" aria-hidden="true">
              {ITEMS_BOTTOM.map((text, idx) => (
                <div key={`btm-b-${idx}`} className="flex items-center shrink-0">
                  <span className="text-xs sm:text-[13px] md:text-sm font-extrabold tracking-wider uppercase text-white whitespace-nowrap px-1.5">
                    {text}
                  </span>
                  <span 
                    className="mx-3.5 sm:mx-5 w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-[#d8f946] text-black font-black text-[9px] sm:text-[10px] flex items-center justify-center shrink-0 shadow-xs"
                    aria-hidden="true"
                  >
                    ✦
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
