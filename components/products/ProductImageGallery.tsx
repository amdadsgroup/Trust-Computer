'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, Laptop, Maximize2, X } from 'lucide-react';

export interface GalleryImageItem {
  id?: string;
  url: string;
  altText?: string | null;
  isPrimary?: boolean | null;
  sortOrder?: number | null;
}

interface ProductImageGalleryProps {
  images: GalleryImageItem[];
  productName: string;
  discountPercent?: number;
}

export default function ProductImageGallery({
  images,
  productName,
  discountPercent = 0,
}: ProductImageGalleryProps) {
  const validImages = useMemo(
    () =>
      (Array.isArray(images) ? images : []).filter(
        (img) => img && typeof img.url === 'string' && img.url.trim().length > 0
      ),
    [images]
  );

  const initialPrimaryIndex = useMemo(() => {
    const idx = validImages.findIndex((img) => img.isPrimary);
    return idx >= 0 ? idx : 0;
  }, [validImages]);

  const [activeIndex, setActiveIndex] = useState<number>(initialPrimaryIndex);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const touchStartXRef = useRef<number | null>(null);
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setActiveIndex(initialPrimaryIndex);
  }, [initialPrimaryIndex]);

  useEffect(() => {
    const activeBtn = thumbRefs.current[activeIndex];
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [activeIndex]);

  useEffect(() => {
    if (!isLightboxOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsLightboxOpen(false);
      if (e.key === 'ArrowLeft' && validImages.length > 1) {
        setActiveIndex((prev) => (prev - 1 + validImages.length) % validImages.length);
      }
      if (e.key === 'ArrowRight' && validImages.length > 1) {
        setActiveIndex((prev) => (prev + 1) % validImages.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLightboxOpen, validImages.length]);

  const hasMultiple = validImages.length > 1;
  const safeIndex =
    validImages.length > 0 ? Math.min(activeIndex, validImages.length - 1) : 0;
  const activeImage = validImages[safeIndex] || null;
  const isActiveBroken = Boolean(activeImage && failedUrls[activeImage.url]);

  const goPrev = () => {
    if (!hasMultiple) return;
    setActiveIndex((prev) => (prev - 1 + validImages.length) % validImages.length);
  };

  const goNext = () => {
    if (!hasMultiple) return;
    setActiveIndex((prev) => (prev + 1) % validImages.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || !hasMultiple) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const diff = touchStartXRef.current - endX;
    touchStartXRef.current = null;
    if (Math.abs(diff) > 40) {
      if (diff > 0) goNext();
      else goPrev();
    }
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Main Product Image Viewer */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="group relative aspect-square bg-slate-50 rounded-2xl border border-slate-200 overflow-hidden flex items-center justify-center p-4 sm:p-6 select-none"
      >
        {activeImage && !isActiveBroken ? (
          <Image
            key={activeImage.url}
            src={activeImage.url}
            alt={activeImage.altText || productName}
            fill
            priority={safeIndex === initialPrimaryIndex}
            unoptimized={Boolean(activeImage.url.startsWith('data:'))}
            sizes="(max-width: 1024px) 100vw, 50vw"
            onClick={() => setIsLightboxOpen(true)}
            onError={() =>
              setFailedUrls((prev) => ({
                ...prev,
                [activeImage.url]: true,
              }))
            }
            className="object-contain p-3 sm:p-5 cursor-zoom-in transition-transform duration-300"
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-center p-6 space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 flex items-center justify-center shadow-2xs">
              <Laptop className="w-7 h-7 text-brand-600" />
            </div>
            <span className="text-xs font-semibold text-slate-500 max-w-xs line-clamp-2">
              {productName}
            </span>
          </div>
        )}

        {/* Discount Badge */}
        {discountPercent > 0 && (
          <span className="absolute top-3.5 left-3.5 z-10 bg-accent-600 text-white text-xs font-bold px-2.5 py-1 rounded-full shadow">
            -{discountPercent}% OFF
          </span>
        )}

        {/* Zoom / Fullscreen Button */}
        {activeImage && !isActiveBroken && (
          <button
            type="button"
            onClick={() => setIsLightboxOpen(true)}
            aria-label="View larger image"
            title="View full image"
            className="absolute top-3.5 right-3.5 z-10 p-2 rounded-xl bg-white/90 hover:bg-white text-slate-700 border border-slate-200 shadow-xs transition opacity-90 sm:opacity-0 sm:group-hover:opacity-100"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        )}

        {/* Previous / Next Navigation Arrows */}
        {hasMultiple && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous product image"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 p-2 rounded-full bg-white/90 hover:bg-white text-slate-800 border border-slate-200 shadow-sm transition active:scale-95"
            >
              <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next product image"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 p-2 rounded-full bg-white/90 hover:bg-white text-slate-800 border border-slate-200 shadow-sm transition active:scale-95"
            >
              <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            {/* Counter Pill */}
            <span className="absolute bottom-3 right-3 z-10 bg-slate-900/75 text-white text-[11px] font-semibold px-2.5 py-0.5 rounded-full backdrop-blur-xs">
              {safeIndex + 1} / {validImages.length}
            </span>
          </>
        )}
      </div>

      {/* Responsive Thumbnail Navigation Strip */}
      {hasMultiple && (
        <div
          role="tablist"
          aria-label="Product image thumbnails"
          className="flex items-center gap-2.5 overflow-x-auto pb-1 scrollbar-none"
        >
          {validImages.map((img, idx) => {
            const isSelected = idx === safeIndex;
            const isThumbBroken = Boolean(failedUrls[img.url]);

            return (
              <button
                key={img.id || `${img.url}-${idx}`}
                ref={(el) => {
                  thumbRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={`View image ${idx + 1} of ${validImages.length}`}
                onClick={() => setActiveIndex(idx)}
                className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl border-2 bg-slate-50 overflow-hidden flex-shrink-0 transition focus:outline-none ${
                  isSelected
                    ? 'border-brand ring-2 ring-brand/20 bg-white'
                    : 'border-slate-200 hover:border-slate-300 opacity-80 hover:opacity-100'
                }`}
              >
                {!isThumbBroken ? (
                  <Image
                    src={img.url}
                    alt={img.altText || `${productName} - view ${idx + 1}`}
                    fill
                    unoptimized={Boolean(img.url.startsWith('data:'))}
                    sizes="80px"
                    loading="lazy"
                    onError={() =>
                      setFailedUrls((prev) => ({
                        ...prev,
                        [img.url]: true,
                      }))
                    }
                    className="object-contain p-1.5"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-400">
                    #{idx + 1}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Lightbox Modal for Full-Resolution Inspection */}
      {isLightboxOpen && activeImage && !isActiveBroken && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${productName} full image view`}
          onClick={() => setIsLightboxOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setIsLightboxOpen(false)}
            aria-label="Close image preview"
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
          >
            <X className="w-6 h-6" />
          </button>

          <div
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="relative w-full max-w-4xl h-[75vh] flex items-center justify-center"
          >
            <Image
              src={activeImage.url}
              alt={activeImage.altText || productName}
              fill
              unoptimized={Boolean(activeImage.url.startsWith('data:'))}
              sizes="100vw"
              className="object-contain"
            />

            {hasMultiple && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Previous image"
                  className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/15 hover:bg-white/25 text-white transition"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Next image"
                  className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/15 hover:bg-white/25 text-white transition"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </>
            )}
          </div>

          {hasMultiple && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="mt-4 flex items-center gap-2 overflow-x-auto max-w-full px-2 pb-1"
            >
              {validImages.map((img, idx) => (
                <button
                  key={img.id || idx}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`relative w-12 h-12 rounded-lg overflow-hidden border-2 bg-white shrink-0 transition ${
                    idx === safeIndex ? 'border-sky-400 scale-105' : 'border-transparent opacity-60 hover:opacity-100'
                  }`}
                >
                  <Image
                    src={img.url}
                    alt={img.altText || `${productName} ${idx + 1}`}
                    fill
                    unoptimized={Boolean(img.url.startsWith('data:'))}
                    sizes="48px"
                    className="object-contain p-1"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
