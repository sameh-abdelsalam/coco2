import { asset } from '../koko/paths';
import React from 'react';

interface StatsCardProps {
  className?: string;
}

export const StatsCard: React.FC<StatsCardProps> = ({ className = '' }) => {
  const stats = [
    { label: 'Artwork', value: '27k+' },
    { label: 'Auction', value: '25k+' },
    { label: 'Artist', value: '12k+' },
  ];

  const avatars = [
    {
      id: 'avatar-1',
      name: 'Elena Rostova',
      image: asset('/images/574577017_122175993854461388_4896917555204571284_n.jpg'),
      border: 'border-[#facc15]',
    },
    {
      id: 'avatar-2',
      name: 'Maya Lin',
      image: asset('/images/574577462_122175993824461388_8686605834491528472_n.jpg'),
      border: 'border-[#22d3ee]',
    },
    {
      id: 'avatar-3',
      name: 'Marcus Vance',
      image: asset('/images/527879113_17964801899952595_5964286608704454038_n.jpg'),
      border: 'border-[#818cf8]',
    },
    {
      id: 'avatar-4',
      name: 'Sofia Chen',
      image: asset('/images/522387787_17963236529952595_1550043071966160496_n.jpg'),
      border: 'border-[#f472b6]',
    },
    {
      id: 'avatar-5',
      name: 'Devon Lee',
      image: asset('/images/520463185_17962437248952595_8312504322118179750_n.jpg'),
      border: 'border-[#ef4444]',
    },
  ];

  return (
    <div className={`relative z-20 w-full w-[min(100%-2rem,1440px)] mx-auto px-4 sm:px-6 lg:px-8 ${className}`}>
      <div 
        id="hero-stats-panel"
        className="w-full bg-[#1b1b1d]/85 backdrop-blur-2xl border border-white/[0.08] rounded-[22px] sm:rounded-[28px] p-4 sm:p-5 md:py-5 md:px-10 flex flex-col md:flex-row md:items-center justify-between gap-5 md:gap-8 shadow-[0_16px_40px_rgba(0,0,0,0.5)]"
      >
        {/* Left Side: 3 Key Metrics */}
        <div className="grid grid-cols-3 gap-5 sm:gap-10 md:gap-14">
          {stats.map((item, idx) => (
            <div key={idx} className="flex flex-col">
              <span className="text-neutral-400 text-xs sm:text-[13px] font-medium tracking-wide">
                {item.label}
              </span>
              <span className="text-white text-xl sm:text-2xl md:text-[28px] font-bold tracking-tight mt-0.5 font-['Plus_Jakarta_Sans',sans-serif]">
                {item.value}
              </span>
            </div>
          ))}
        </div>

        {/* Right Side: Art ETH & Overlapping Avatars */}
        <div className="flex flex-col items-start md:items-end gap-2.5 border-t md:border-t-0 border-white/[0.08] pt-3.5 md:pt-0">
          <div className="flex items-center gap-2">
            <span className="text-neutral-400 text-xs sm:text-[13px] font-medium">Art</span>
            <span className="text-white text-sm sm:text-base font-bold tracking-tight">3.4 ETH</span>
          </div>

          <div className="flex items-center">
            {avatars.map((av) => (
              <div 
                key={av.id}
                className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border-2 ring-2 ring-[#1b1b1d] -ml-2 first:ml-0 hover:z-30 hover:scale-110 transition-transform cursor-pointer shadow-md ${av.border}`}
                title={av.name}
              >
                <img
                  src={av.image}
                  alt={av.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
