import { preloadProductImage } from '../../utils/productImageFormats.js';
import { useStorefront } from '../../localization/StorefrontContext.jsx';
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useTransform,
} from 'framer-motion';
import {
  X,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Loader2,
} from 'lucide-react';
import ProgressiveImage from '../ui/ProgressiveImage.jsx';

export default function ImageGalleryModal({ images, initialIndex, displayedPhoto, onClose, containThumbnails = false }) {
  const { t: translateText } = useStorefront();

  const dialog = useRef(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [isZoomed, setIsZoomed] = useState(false);
  const [imageStatus, setImageStatus] = useState(displayedPhoto ? 'ready' : 'loading');
  const photo = currentIndex === initialIndex ? displayedPhoto : null;
  const isImgLoaded = imageStatus === 'ready';

  const isDraggingRef = useRef(false);

  // --- KAMERA EFEKAT ---
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const invertedX = useTransform(x, (v) => v);
  const invertedY = useTransform(y, (v) => v);

  // --- PRELOADING ---
  useEffect(() => {
    if (!isImgLoaded || images.length < 2) return;
    const cleanups = [];
    const len = images.length;
    const neighbors = new Set([(currentIndex + 1) % len, (currentIndex + 2) % len, (currentIndex - 1 + len) % len]);
    neighbors.delete(currentIndex);
    if (displayedPhoto) neighbors.delete(initialIndex);
    neighbors.forEach(idx => {
      const src = images[idx]?.url;
      if (!src) return;
      const img = new Image(); img.fetchPriority = 'low';
      let cleanup;
      img.onload = img.onerror = () => cleanup?.();
      cleanup = preloadProductImage(img, src); cleanups.push(cleanup);
    });
    return () => cleanups.forEach(cleanup => cleanup());
  }, [currentIndex, images, initialIndex, displayedPhoto, isImgLoaded]);

  // Navigacija tastaturom
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!isZoomed) {
        if (e.key === 'ArrowLeft') changeImage('prev');
        if (e.key === 'ArrowRight') changeImage('next');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, isZoomed, images, initialIndex, displayedPhoto, onClose]);

  const selectImage = (index) => {
    if (index === currentIndex) return;
    setIsZoomed(false);
    x.set(0);
    y.set(0);
    setImageStatus(index === initialIndex && displayedPhoto ? 'ready' : 'loading');
    setCurrentIndex(index);
  };

  const changeImage = (direction) => {
    const step = direction === 'next' ? 1 : -1;
    selectImage((currentIndex + step + images.length) % images.length);
  };

  const toggleZoom = (e) => {
    e?.stopPropagation();
    if (!isImgLoaded) return;
    x.set(0);
    y.set(0);
    setIsZoomed(!isZoomed);
  };

  const handleDraggerClick = (e) => {
    e.stopPropagation();
    if (isDraggingRef.current) return;
    toggleZoom(e);
  };

  return (
    <dialog ref={dialog} aria-label={translateText('Galerija slika')} onCancel={event => { event.preventDefault(); onClose(); }}
      className="product-gallery-dialog">
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-200 bg-black/95 backdrop-blur-md flex flex-col items-center justify-center"
      >
        <button
          type="button" aria-label={translateText('Zatvori galeriju')}
          onClick={event => { event.stopPropagation(); onClose(); }}
          className="absolute top-5 right-5 p-3 bg-white/10 hover:bg-white/20 rounded-full text-white transition-colors z-250"
        >
          <X size={24} />
        </button>

        <div className="relative w-full h-full flex items-center justify-center p-4 md:p-10 overflow-hidden">
          {/* Strelice */}
          {images.length > 1 && !isZoomed && (
            <>
              <button type="button" aria-label={translateText('Prethodna slika')}
                onClick={(e) => {
                  e.stopPropagation();
                  changeImage('prev');
                }}
                className="absolute left-4 md:left-8 p-3 bg-black/50 hover:bg-black/70 text-white rounded-full transition-colors z-40 hidden md:flex items-center justify-center border border-white/10"
              >
                <ChevronLeft size={24} />
              </button>
              <button type="button" aria-label={translateText('Sledeća slika')}
                onClick={(e) => {
                  e.stopPropagation();
                  changeImage('next');
                }}
                className="absolute right-4 md:right-8 p-3 bg-black/50 hover:bg-black/70 text-white rounded-full transition-colors z-40 hidden md:flex items-center justify-center border border-white/10"
              >
                <ChevronRight size={24} />
              </button>
            </>
          )}

          <div
            className="relative flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Loader */}
            {imageStatus === 'loading' && (
              <div className="absolute inset-0 flex items-center justify-center z-0">
                <Loader2 className="w-10 h-10 text-white animate-spin" />
              </div>
            )}
            {imageStatus === 'error' && (
              <p role="status" className="text-white">{translateText('Slika trenutno nije dostupna.')}</p>
            )}

            {/* SLIKA */}
            <motion.div
              key={`img-${currentIndex}`}
              animate={{ scale: isZoomed ? 2.5 : 1 }}
              style={{
                x: isZoomed ? invertedX : 0,
                y: isZoomed ? invertedY : 0,
                touchAction: 'none',
              }}
              transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              className={`
                max-w-[94vw] rounded-lg shadow-2xl select-none
                ${imageStatus === 'error' ? 'hidden' : ''}
                ${isZoomed ? '' : 'cursor-zoom-in'}
              `}
            >
              {photo ? (
                <img
                  src={photo.src}
                  alt={photo.alt}
                  loading="eager"
                  fetchPriority="high"
                  style={{ width: `min(94vw, calc(${images.length > 1 ? '80dvh' : '94dvh'} * ${photo.aspectRatio}))` }}
                  className="block h-auto rounded-lg"
                  onError={() => setImageStatus('error')}
                />
              ) : (
                <ProgressiveImage
                  src={images[currentIndex].url || images[currentIndex].thumb || '/images/product-placeholder.svg'}
                  thumbSrc={images[currentIndex].thumb}
                  alt={translateText("Gallery preview")}
                  loading="eager"
                  fetchPriority="high"
                  onLoad={() => setImageStatus('ready')}
                  onError={() => setImageStatus('error')}
                  className="max-w-[90vw] max-h-[80vh] object-contain rounded-lg"
                />
              )}
            </motion.div>

            {/* Dragger */}
            {isZoomed && isImgLoaded && (
              <motion.div
                className="fixed -inset-[200%] z-200 cursor-grab active:cursor-grabbing"
                style={{ x, y }}
                drag
                dragElastic={0.2}
                dragMomentum={true}
                dragTransition={{ power: 0.05, timeConstant: 100 }}
                onDragStart={() => {
                  isDraggingRef.current = true;
                }}
                onDragEnd={() => {
                  setTimeout(() => {
                    isDraggingRef.current = false;
                  }, 50);
                }}
                onClick={handleDraggerClick}
              />
            )}

            {!isZoomed && isImgLoaded && (
              <div
                className="absolute inset-0 z-10 cursor-zoom-in"
                onClick={toggleZoom}
              />
            )}

            {isImgLoaded && (
              <button type="button" onClick={toggleZoom} aria-pressed={isZoomed} className="absolute bottom-4 right-4 bg-black/50 px-3 py-1.5 rounded-full text-white text-xs font-medium flex items-center gap-2 backdrop-blur-sm border border-white/10 z-210">
                {isZoomed ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
                {translateText(isZoomed ? 'Klikni za izlaz' : 'Klikni za zum')}
              </button>
            )}
          </div>
        </div>

        {/* Thumbnails */}
        {images.length > 1 && !isZoomed && (
          <div
            className="w-full h-24 bg-black/40 backdrop-blur-md flex items-center justify-center gap-2 p-4 overflow-x-auto z-40 absolute bottom-0 border-t border-white/10"
            onClick={(e) => e.stopPropagation()}
          >
            {images.map((img, idx) => (
              <button
                key={idx} type="button" aria-label={translateText('Slika {number}', { number: idx + 1 })} aria-pressed={currentIndex === idx}
                onClick={(e) => {
                  e.stopPropagation();
                  selectImage(idx);
                }}
                className={`relative h-14 w-14 rounded-lg overflow-hidden border-2 transition-all shrink-0 ${
                  currentIndex === idx
                    ? 'border-white scale-110 shadow-lg'
                    : 'border-transparent opacity-50 hover:opacity-100'
                }`}
              >
                <ProgressiveImage
                  src={img.thumb || img.url || '/placeholder.png'}
                  className={`w-full h-full ${containThumbnails ? 'object-contain bg-white p-1' : 'object-cover'}`}
                  alt={translateText(`thumbnail-${idx}`)}
                />
              </button>
            ))}
          </div>
        )}
      </motion.div>
    </AnimatePresence>
    </dialog>
  );
}
