import { apiProducts } from '../coco/store-data';
import { thumb } from '../coco/images';
import React from 'react';

interface NftCardItem {
  id: string;
  image: string;
  title: string;
}

interface HeroNftGalleryProps {
  isBackgroundMode?: boolean;
}

/** Moving columns of the store's product photos behind and beside the hero. */

/** The store's own product photos (never demo pictures); empty when no product has one. */
function columns() {
  const photos: NftCardItem[] = apiProducts()
    .flatMap((p) => (p.images?.length ? p.images : p.image ? [p.image] : []).slice(0, 1).map((img) => ({ id: p.id, image: thumb(img) ?? img, title: p.name })))
    .slice(0, 20);
  if (photos.length === 0) return null;
  const at = (i: number) => ({ ...photos[i % photos.length], id: `${photos[i % photos.length].id}-${i}` });
  const col = (start: number) => [0, 1, 2, 3, 4].map((k) => at(start + k));
  return { MOBILE_ITEMS: [0, 1, 2, 3].map(at), COL1: col(0), COL2: col(5), COL3: col(2), COL4: col(7) };
}

const dup2 = (list: NftCardItem[]) => [...list, ...list];
const dup3 = (list: NftCardItem[]) => [...list, ...list, ...list];

const maskStyle: React.CSSProperties = {
  maskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.8) 3%, black 8%, black 92%, rgba(0,0,0,0.8) 97%, transparent 100%)',
  WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.8) 3%, black 8%, black 92%, rgba(0,0,0,0.8) 97%, transparent 100%)',
};

export const HeroNftGallery: React.FC<HeroNftGalleryProps> = ({ isBackgroundMode = false }) => {
  const cols = columns();
  if (!cols) return null;
  const { MOBILE_ITEMS, COL1, COL2, COL3, COL4 } = cols;
  // ── MOBILE BACKGROUND MODE: 4 صور، animation شغالة ─────────────────
  if (isBackgroundMode) {
    return (
      <div aria-hidden="true" className="relative w-full h-full min-h-full overflow-hidden select-none opacity-40 scale-105 sm:scale-100" style={maskStyle}>
        <div
          className="absolute top-1/4 left-1/4 w-48 h-48 rounded-full bg-[#d8f946] opacity-15 pointer-events-none -z-10"
          aria-hidden="true"
          style={{ filter: 'blur(45px)', transform: 'translateZ(0)' }}
        />
        <div
          className="absolute bottom-1/4 right-1/4 w-48 h-48 rounded-full bg-[#38bdf8] opacity-15 pointer-events-none -z-10"
          aria-hidden="true"
          style={{ filter: 'blur(45px)', transform: 'translateZ(0)' }}
        />

        <div className="w-full h-[125%] -mt-[6%] sm:-mt-[5%] flex items-center justify-start gap-2.5 sm:gap-3.5 transform -rotate-[4.5deg] origin-center px-2 sm:px-3">
          {/* Col A — UP */}
          <div className="flex-1 max-w-[102px] sm:max-w-[120px] min-w-0 h-full overflow-hidden">
            <div className="flex flex-col gap-2.5 sm:gap-3.5 animate-marquee-up-col1">
              {dup3(MOBILE_ITEMS).map((item, idx) => (
                <NftCard key={`ma-${idx}`} item={item} priority={idx < 2} />
              ))}
            </div>
          </div>
          {/* Col B — DOWN */}
          <div className="flex-1 max-w-[102px] sm:max-w-[120px] min-w-0 h-full overflow-hidden">
            <div className="flex flex-col gap-2.5 sm:gap-3.5 animate-marquee-down-col2" style={{ animationDelay: '-8s' }}>
              {dup3([...MOBILE_ITEMS].reverse()).map((item, idx) => (
                <NftCard key={`mb-${idx}`} item={item} priority={idx < 2} />
              ))}
            </div>
          </div>
          {/* Col C — UP offset */}
          <div className="flex-1 max-w-[102px] sm:max-w-[120px] min-w-0 h-full overflow-hidden">
            <div className="flex flex-col gap-2.5 sm:gap-3.5 animate-marquee-up-col3" style={{ animationDelay: '-5s' }}>
              {dup3(MOBILE_ITEMS).map((item, idx) => (
                <NftCard key={`mc-${idx}`} item={item} priority={idx < 2} />
              ))}
            </div>
          </div>
          {/* Col D — DOWN offset */}
          <div className="flex-1 max-w-[102px] sm:max-w-[120px] min-w-0 h-full overflow-hidden">
            <div className="flex flex-col gap-2.5 sm:gap-3.5 animate-marquee-down-col4" style={{ animationDelay: '-12s' }}>
              {dup3([...MOBILE_ITEMS].reverse()).map((item, idx) => (
                <NftCard key={`md-${idx}`} item={item} priority={idx < 2} />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── DESKTOP MODE: 5 صور كاملة، animation شغالة ──────────────────────
  return (
    <div aria-hidden="true" className="relative w-full h-full min-h-full max-h-none overflow-hidden select-none opacity-100" style={maskStyle}>
      <div
        className="absolute top-1/4 left-1/4 w-48 h-48 rounded-full bg-[#d8f946] opacity-15 pointer-events-none -z-10"
        aria-hidden="true"
        style={{ filter: 'blur(45px)', transform: 'translateZ(0)' }}
      />
      <div
        className="absolute bottom-1/4 right-1/4 w-48 h-48 rounded-full bg-[#38bdf8] opacity-15 pointer-events-none -z-10"
        aria-hidden="true"
        style={{ filter: 'blur(45px)', transform: 'translateZ(0)' }}
      />
      <div
        className="absolute top-1/2 right-1/3 w-40 h-40 rounded-full bg-[#f59e0b] opacity-15 pointer-events-none -z-10"
        aria-hidden="true"
        style={{ filter: 'blur(40px)', transform: 'translateZ(0)' }}
      />

      <div className="w-full h-[125%] -mt-[6%] sm:-mt-[5%] flex items-center justify-start gap-2.5 sm:gap-3.5 md:gap-4 transform -rotate-[4.5deg] origin-center pointer-events-auto px-2 sm:px-3">
        {/* Col 1 — UP */}
        <div className="flex-1 max-w-[102px] sm:max-w-[114px] md:max-w-[125px] lg:max-w-[136px] min-w-0 h-full overflow-hidden">
          <div className="flex flex-col gap-2.5 sm:gap-3.5 animate-marquee-up-col1">
            {dup2(COL1).map((item, idx) => (
              <NftCard key={`c1-${item.id}-${idx}`} item={item} priority={idx < 2} />
            ))}
          </div>
        </div>
        {/* Col 2 — DOWN */}
        <div className="flex-1 max-w-[102px] sm:max-w-[114px] md:max-w-[125px] lg:max-w-[136px] min-w-0 h-full overflow-hidden">
          <div className="flex flex-col gap-2.5 sm:gap-3.5 animate-marquee-down-col2">
            {dup2(COL2).map((item, idx) => (
              <NftCard key={`c2-${item.id}-${idx}`} item={item} priority={false} />
            ))}
          </div>
        </div>
        {/* Col 3 — UP */}
        <div className="flex-1 max-w-[102px] sm:max-w-[114px] md:max-w-[125px] lg:max-w-[136px] min-w-0 h-full overflow-hidden">
          <div className="flex flex-col gap-2.5 sm:gap-3.5 animate-marquee-up-col3">
            {dup2(COL3).map((item, idx) => (
              <NftCard key={`c3-${item.id}-${idx}`} item={item} priority={false} />
            ))}
          </div>
        </div>
        {/* Col 4 — DOWN */}
        <div className="flex-1 max-w-[102px] sm:max-w-[114px] md:max-w-[125px] lg:max-w-[136px] min-w-0 h-full overflow-hidden">
          <div className="flex flex-col gap-2.5 sm:gap-3.5 animate-marquee-down-col4">
            {dup2(COL4).map((item, idx) => (
              <NftCard key={`c4-${item.id}-${idx}`} item={item} priority={false} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

interface NftCardProps {
  item: NftCardItem;
  priority: boolean;
}

const NftCard: React.FC<NftCardProps> = ({ item, priority }) => (
  <div
    className="group relative w-full aspect-[1/1.55] rounded-t-full rounded-b-full overflow-hidden bg-[#111112] border border-white/[0.1] hover:border-[#d8f946]/60 flex items-center justify-center p-0.5 sm:p-1"
    style={{ transition: 'border-color 300ms ease' }}
  >
    <div className="relative w-full h-full flex items-center justify-center bg-[#0d0d0e] rounded-t-full rounded-b-full overflow-hidden">
      <img
        src={item.image}
        alt={item.title}
        referrerPolicy="no-referrer"
        width={136}
        height={211}
        className="w-full h-full object-cover rounded-t-full rounded-b-full group-hover:scale-105"
        style={{ transition: 'transform 500ms ease' }}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'low'}
        decoding="async"
      />
      <div
        className="absolute inset-0 bg-black/15 rounded-t-full rounded-b-full pointer-events-none group-hover:bg-transparent"
        aria-hidden="true"
        style={{ transition: 'background-color 300ms ease' }}
      />
    </div>
  </div>
);
