import React from 'react';

const MARQUEE_ITEMS = [
  'أقوى سيارات اللاسلكي والريموت 2026',
  'سيارات دريفت ورالي 4x4 وشاحنات مانستر',
  'محركات فائقة السرعة حتى 50 كم/س',
  'تحكم لاسلكي 2.4GHz بدون تداخل',
  'هياكل متينة ومقاومة للصدمات',
  'معاينة وتجربة السيارة قبل الدفع',
  'ضمان استبدال وسرعة توصيل',
  'بطاريات ليثيوم وشواحن سريعة مرفقة',
  'أفضل الأسعار والعروض في مصر',
  'BigBoyz RC • أداء وقوة استثنائية',
];

export const MarqueeBanner: React.FC = () => {
  return (
    <div 
      id="hero-marquee-divider"
      dir="ltr"
      className="relative z-50 w-full overflow-hidden bg-[#d8f946] text-black py-2 sm:py-2.5 border-y-2 border-black/90 shadow-[0_12px_32px_rgba(0,0,0,0.95)] select-none flex whitespace-nowrap [isolation:isolate]"
    >
      <div className="flex w-max shrink-0 animate-marquee-flow">
        
        {/* Block A: Continuous stream */}
        <div className="flex shrink-0 items-center">
          {MARQUEE_ITEMS.map((item, idx) => (
            <div key={`m-a-${idx}`} className="flex items-center shrink-0">
              <span className="text-xs sm:text-[13px] md:text-sm font-extrabold tracking-wider uppercase whitespace-nowrap px-1.5 text-black">
                {item}
              </span>
              <span 
                className="mx-3.5 sm:mx-4.5 w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-black text-[#d8f946] font-black text-[9px] sm:text-[10px] flex items-center justify-center shrink-0 shadow-xs"
                aria-hidden="true"
              >
                ★
              </span>
            </div>
          ))}
        </div>

        {/* Block B: Seamless clone */}
        <div className="flex shrink-0 items-center" aria-hidden="true">
          {MARQUEE_ITEMS.map((item, idx) => (
            <div key={`m-b-${idx}`} className="flex items-center shrink-0">
              <span className="text-xs sm:text-[13px] md:text-sm font-extrabold tracking-wider uppercase whitespace-nowrap px-1.5 text-black">
                {item}
              </span>
              <span 
                className="mx-3.5 sm:mx-4.5 w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-black text-[#d8f946] font-black text-[9px] sm:text-[10px] flex items-center justify-center shrink-0 shadow-xs"
                aria-hidden="true"
              >
                ★
              </span>
            </div>
          ))}
        </div>

      </div>
    </div>
  );
};
