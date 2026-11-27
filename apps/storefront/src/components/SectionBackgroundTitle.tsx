import React from 'react';

interface SectionBackgroundTitleProps {
  title: string;
  subtitle?: string;
}

export const SectionBackgroundTitle: React.FC<SectionBackgroundTitleProps> = ({
  title,
  subtitle,
}) => {
  return (
    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-screen max-w-[100vw] flex flex-col items-center justify-center pointer-events-none select-none z-0 overflow-hidden py-4">
      {/* Giant Translucent Watermark Text - Very faint, non-distracting */}
      <span className="text-7xl sm:text-[10rem] lg:text-[14rem] font-black uppercase tracking-widest text-transparent bg-clip-text bg-gradient-to-b from-white/[0.05] via-white/[0.02] to-transparent whitespace-nowrap leading-none">
        {title}
      </span>
      {subtitle && (
        <span className="text-sm sm:text-lg lg:text-xl font-extrabold text-white/[0.04] tracking-widest uppercase mt-1 sm:mt-2">
          {subtitle}
        </span>
      )}
    </div>
  );
};
