import React from 'react';

const WALLET_TEXTS = [
  'INSTAPAY EGYPT',
  'VODAFONE CASH',
  'ORANGE CASH',
  'ETISALAT CASH',
  'WE PAY',
  'CIB SMART WALLET',
  'NBE PHONE CASH',
  'BANQUE MISR WALLET',
  'QNB ALAHLI E-WALLET',
  'ALEX BANK WALLET',
  'CASH ON DELIVERY',
];

export const Partners: React.FC = () => {
  return (
    <div 
      id="partners" 
      dir="ltr"
      className="relative z-10 w-full py-4 sm:py-5 border-y border-white/[0.08] bg-transparent select-none overflow-hidden flex whitespace-nowrap [isolation:isolate] my-4 sm:my-6"
    >
      <div className="flex w-max shrink-0 animate-marquee-flow items-center">
        
        {/* Block A: Primary Pure Text Marquee */}
        <div className="flex shrink-0 items-center">
          {WALLET_TEXTS.map((wallet, idx) => (
            <div key={`w-a-${idx}`} className="flex items-center shrink-0">
              <span className="font-bricolage text-xs sm:text-sm md:text-base font-extrabold tracking-widest text-white hover:text-[#d8f946] transition-colors uppercase whitespace-nowrap px-3 sm:px-4 cursor-pointer">
                {wallet}
              </span>
              <span 
                className="mx-3 sm:mx-4 text-[#d8f946] font-bold text-xs sm:text-sm select-none"
                aria-hidden="true"
              >
                ✦
              </span>
            </div>
          ))}
        </div>

        {/* Block B: Identical Seamless Clone */}
        <div className="flex shrink-0 items-center" aria-hidden="true">
          {WALLET_TEXTS.map((wallet, idx) => (
            <div key={`w-b-${idx}`} className="flex items-center shrink-0">
              <span className="font-bricolage text-xs sm:text-sm md:text-base font-extrabold tracking-widest text-white hover:text-[#d8f946] transition-colors uppercase whitespace-nowrap px-3 sm:px-4 cursor-pointer">
                {wallet}
              </span>
              <span 
                className="mx-3 sm:mx-4 text-[#d8f946] font-bold text-xs sm:text-sm select-none"
                aria-hidden="true"
              >
                ✦
              </span>
            </div>
          ))}
        </div>

      </div>
    </div>
  );
};
