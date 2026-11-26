import React from 'react';

export const LimeSectionDivider: React.FC = () => {
  return (
    <div className="relative z-50 w-full my-6 sm:my-10 py-3 select-none pointer-events-none [isolation:isolate]">
      {/* Solid Uniform Ultra-Thin (1px) Neon Lime Line Angled (-1.5deg) Spanning 50vw Beyond Left & Right Screen Boundaries */}
      <div 
        dir="ltr"
        className="absolute inset-x-[-50vw] top-1/2 -translate-y-1/2 z-50 h-[1px] bg-[#d8f946] shadow-[0_0_10px_rgba(216,249,70,0.7)] -rotate-1 sm:-rotate-[1.5deg] transform-gpu opacity-90" 
      />
    </div>
  );
};
