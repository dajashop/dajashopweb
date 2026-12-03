import { useStorefront } from '../../localization/StorefrontContext.jsx';
import React, { lazy, Suspense, useState, useMemo, useEffect } from 'react';
import { Box, Maximize2, Image as ImageIcon } from 'lucide-react';
import ClientOnly from '../ClientOnly.jsx';
const Watch3DViewer = import.meta.env.SSR ? () => null : lazy(() => import('../Watch3DViewer.jsx'));
import { PRODUCT_GALLERY_SIZES, productGallerySrcSet } from '../../utils/productImageFormats.js';
const ImageGalleryModal = import.meta.env.SSR ? () => null : lazy(() => import('../modals/ImageGalleryModal.jsx'));
import ProgressiveImage from '../ui/ProgressiveImage.jsx';
import './ProductGallery.css';
export default function ProductGallery({ product, loading = false }) {
  const { t: translateText } = useStorefront();

  const [activeIndex, setActiveIndex] = useState(0);
  const [openGallery, setOpenGallery] = useState(null);
  const [totalTabs, setTotalTabs] = useState(4); // default: 4 taba za manje ekrane

  // Breakpoint logika: 700-999 => 8 taba, 1000-1299 => 7 taba, 1300+ => 10 taba
  useEffect(() => {
    const calcTabs = (w) => {
      if (w >= 1300) return 10;
      if (w >= 1000) return 7;
      if (w >= 700) return 8;
      return 4;
    };
    const update = () => {
      if (typeof window === 'undefined') return;
      setTotalTabs(calcTabs(window.innerWidth));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  // Priprema liste medija (3D + Slike)
  const mediaList = useMemo(() => {
    if (!product) return [];
    const list = [];
    const images =
      product.images && product.images.length > 0
        ? product.images.map((img) =>
            typeof img === 'string' ? { url: img } : img,
          )
        : product.image
          ? [{ url: product.image }]
          : [];
    images.forEach((img, i) => {
      list.push({
        type: 'image',
        src: img.url,
        srcSet: productGallerySrcSet(img),
        thumb:
          img.thumb || (i === 0 ? product.thumbnailUrl || img.url : img.url),
        altText: img.altText || img.alt_text || '',
        id: `img-${i}`,
        imageIndex: i,
      });
    });
    // A photograph is visible immediately, including without JavaScript.
    if (product.model3DUrl) {
      list.push({ type: '3d', src: product.model3DUrl, id: 'model-3d' });
    }
    // Dodajemo indeks da bismo ga sačuvali čak i kada neke thumb-ove sakrijemo
    return list.map((item, idx) => ({ ...item, mediaIndex: idx }));
  }, [product]);

  // Thumbs: brojimo samo slike u limit (3D se prikazuje ali ne "pojede" slot)
  const imageItems = mediaList.filter((item) => item.type === 'image');
  const nonImageItems = mediaList.filter((item) => item.type !== 'image');

  const hasOverflow = imageItems.length > totalTabs;
  const visibleImages = hasOverflow
    ? imageItems.slice(0, totalTabs - 1)
    : imageItems;
  const hiddenImages = hasOverflow ? imageItems.slice(totalTabs - 1) : [];
  const hasHiddenImages = hiddenImages.length > 0;

  // Kombinujemo: prvo 3D ili drugi ne-image, pa vidljive slike
  const visibleThumbs = [...nonImageItems, ...visibleImages];

  const galleryImages = useMemo(
    () =>
      mediaList
        .filter((m) => m.type === 'image')
        .map((m) => ({ url: m.src, thumb: m.thumb || m.src })),
    [mediaList],
  );

  const activeItem = mediaList[activeIndex] || mediaList[0];
  const defaultAlt = `${product.brand || ''} ${product.name || ''}`.trim();
  const mainImageAlt =
    activeItem?.altText || product.seo?.imageAltText || defaultAlt || product.name;

  if (!product) return null;

  return (
    <div className={`product__gallery${product.department === 'naocare' ? ' product__gallery--eyewear' : ''}`}>
      {openGallery && (
        <Suspense fallback={null}>
          <ImageGalleryModal
            images={galleryImages}
            containThumbnails={product.department === 'naocare'}
            initialIndex={openGallery.index}
            displayedPhoto={openGallery.photo}
            onClose={() => setOpenGallery(null)}
          />
        </Suspense>
      )}

      {/* Glavni Prikaz */}
      <div className="product__main-view card relative group">
        {loading ? null : activeItem?.type === '3d' ? (
          <div className="view-3d-wrapper" data-lenis-prevent>
            <ClientOnly><Watch3DViewer modelUrl={activeItem.src} /></ClientOnly>
          </div>
        ) : (
          <button type="button" aria-haspopup="dialog" disabled={!activeItem} aria-label={translateText('Uvećaj sliku: {name}', { name: mainImageAlt })}
            className="view-image-wrapper cursor-zoom-in relative overflow-hidden"
            onClick={event => {
              if (!activeItem) return;
              const image = event.currentTarget.querySelector('img');
              const photo = image?.currentSrc && image.naturalWidth > 0 && image.naturalHeight > 0
                ? { src: image.currentSrc, alt: image.alt, aspectRatio: image.naturalWidth / image.naturalHeight }
                : null;
              setOpenGallery({ index: activeItem.imageIndex, photo });
            }}
          >
            <ProgressiveImage
              src={activeItem?.src}
              srcSet={activeItem?.srcSet}
              sizes={activeItem?.srcSet ? PRODUCT_GALLERY_SIZES : undefined}
              loading="eager"
              fetchPriority="high"
              thumbSrc={activeItem?.thumb}
              alt={translateText(mainImageAlt)}
              className="product__img-full"
            />
            <span className="absolute bottom-4 right-4 bg-black/60 backdrop-blur-sm text-white p-2.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none transform translate-y-2 group-hover:translate-y-0">
              <Maximize2 size={20} />
            </span>
          </button>
        )}
      </div>

      {/* Thumbnails */}
      {mediaList.length > 1 && (
        <div className="product__thumbs">
          {visibleThumbs.map((item) => {
            const isActive = activeIndex === item.mediaIndex;
            return (
              <button
                key={item.id}
                onClick={() => setActiveIndex(item.mediaIndex)}
                className={`thumb-btn ${isActive ? 'is-active' : ''}`}
              >
                {loading ? null : item.type === '3d' ? (
                  <div className="thumb-icon">
                    <Box size={20} strokeWidth={1.5} />
                    <span>{translateText("3D")}</span>
                  </div>
                ) : (
                  <ProgressiveImage
                    src={item.thumb || item.src}
                    alt={
                      translateText(item.altText ||
                      `${defaultAlt || product.name} - slika ${(item.imageIndex || 0) + 1}`)
                    }
                    className="thumb-img" loading="lazy" fetchPriority="low" decoding="async"
                  />
                )}
              </button>
            );
          })}

          {hasHiddenImages && (
            <button
              type="button"
              className="thumb-btn more-thumb"
              onClick={() => {
                // Pozicioniramo se na prvu sakrivenu sliku i odmah otvaramo fullscreen
                setActiveIndex(hiddenImages[0].mediaIndex);
                setOpenGallery({ index: hiddenImages[0].imageIndex });
              }}
            >
              <div className="more-thumb__overlay">
                <ImageIcon size={18} strokeWidth={1.5} />
                <span>+{translateText(hiddenImages.length)}</span>
              </div>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
