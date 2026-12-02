import { thumb } from '../../koko/images';
import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { WebsiteProduct } from '../../services/productService';

interface ProductGalleryProps {
  product: WebsiteProduct;
  /** The picked variant's own image, shown instead of the gallery image when set. */
  variantImage?: string;
  soldOut: boolean;
}

export const ProductGallery: React.FC<ProductGalleryProps> = ({ product, variantImage, soldOut }) => {
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [showVariantImage, setShowVariantImage] = useState(true);

  // Browsing the thumbnails hides the variant's image; picking a variant with an image brings it back.
  useEffect(() => {
    setShowVariantImage(true);
  }, [variantImage]);

  const selectImage = (idx: number) => {
    setShowVariantImage(false);
    setSelectedImageIndex(idx);
  };

  const images = product.images;
  const mainImage = (showVariantImage && variantImage) || images[selectedImageIndex] || images[0];

  return (
    <div className="lg:col-span-7 flex flex-col justify-start gap-3 h-full">
      {/* Main Display Image */}
      <div className="relative w-full aspect-[4/3] max-h-[340px] sm:max-h-[380px] lg:max-h-[420px] rounded-2xl overflow-hidden group shadow-lg bg-[#101012] flex items-center justify-center p-2">
        {mainImage && (
          <img
            src={mainImage}
            alt={product.title}
            className="w-full h-full object-contain transition-transform duration-700 group-hover:scale-105"
          />
        )}
        {/* Soft gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />

        {/* Badges on Top Right */}
        <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5">
          <span className="px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-[11px] font-bold text-[#d8f946] border border-[#d8f946]/30">
            {product.category}
          </span>
          {soldOut && (
            <span className="px-3 py-1 rounded-full bg-red-600/80 backdrop-blur-md text-[11px] font-bold text-white border border-red-500/50">
              نفدت الكمية بالمخزن
            </span>
          )}
        </div>

        {/* Gallery Navigation Arrows */}
        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => selectImage(selectedImageIndex > 0 ? selectedImageIndex - 1 : images.length - 1)}
              aria-label="الصورة السابقة"
              className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/80 transition-colors border border-white/10"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => selectImage(selectedImageIndex < images.length - 1 ? selectedImageIndex + 1 : 0)}
              aria-label="الصورة التالية"
              className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/80 transition-colors border border-white/10"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Thumbnails Row */}
      {images.length > 1 && (
        <div className="flex items-center gap-2.5 overflow-x-auto pb-1 scrollbar-none">
          {images.map((img, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => selectImage(idx)}
              aria-label={`عرض الصورة ${idx + 1}`}
              aria-pressed={selectedImageIndex === idx}
              className={`relative w-16 h-18 sm:w-18 sm:h-20 rounded-lg overflow-hidden shrink-0 border-2 transition-all cursor-pointer bg-[#101012] flex items-center justify-center p-1 ${
                selectedImageIndex === idx
                  ? 'border-[#d8f946] scale-105 shadow-md shadow-[#d8f946]/20'
                  : 'border-white/10 opacity-60 hover:opacity-100 hover:border-white/30'
              }`}
            >
              <img src={thumb(img)} alt="" loading="lazy" decoding="async" className="w-full h-full object-contain" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
