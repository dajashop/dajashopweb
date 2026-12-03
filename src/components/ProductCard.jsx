import { catalogImageSrcSet, CATALOG_IMAGE_SIZES } from '../utils/catalogImages.js';
import { useStorefront } from '../localization/StorefrontContext.jsx';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import './ProductCard.css';
import Link from './ProductLink.jsx';

import { useCart } from '../hooks/useCart.js';
import { useFlash } from '../hooks/useFlash.js';
import { useWishlist } from '../context/WishlistProvider.jsx';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import { Edit3, Heart, Trash2, Star, Eye, EyeOff } from 'lucide-react'; // Dodate ikonice
import { adminCatalogApi, isAdminEmail } from '../services/dajaPlatform';
import { deleteProduct, saveProduct } from '../services/products';
import CatalogCardImage from './CatalogCardImage.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { sellingPrice } from '../utils/productPrice.js';
import { isProcurementUnavailable } from '../utils/productAvailability.js';

import useProductEditors from '../pages/Admin/components/useProductEditors.jsx';
import ConfirmModal from '../components/modals/ConfirmModal.jsx';

const slideVariants = {
  enter: direction => ({ x: direction > 0 ? '100%' : direction < 0 ? '-100%' : 0, opacity: 1 }),
  center: { x: 0, opacity: 1, zIndex: 1 },
  exit: direction => direction
    ? { x: direction > 0 ? '-100%' : '100%', opacity: 1, zIndex: 0 }
    : { x: 0, opacity: 0, transition: { duration: 0 } },
};

const swipeConfidenceThreshold = 10000;
const swipePower = (offset, velocity) => Math.abs(offset) * velocity;

function ProductCard({ p, priority = false, blankImage = false, showPurchase = true, productHref, onProductOpen }) {
  const { t: translateText, money } = useStorefront();
  const productLinkEvents = onProductOpen && {
    onClick: onProductOpen,
    onAuxClick: event => { if (event.button === 1) onProductOpen(); },
  };

  const isEyewear = p.department === 'naocare';
  const { dispatch } = useCart();
  const { flash } = useFlash();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const { user, staffReady } = useAuth();

  const isLiked = isInWishlist(p.id);

  // Stanja za modale
  const { openEditor, editors } = useProductEditors();
  const [isLoadingEditor, setIsLoadingEditor] = useState(false);
  const [deleteId, setDeleteId] = useState(null);
  const [isFlagMenuOpen, setIsFlagMenuOpen] = useState(false);

  // Slider
  const [page, setPage] = useState(0);
  const [swipeDirection, setSwipeDirection] = useState(0);
  const unlockTimer = useRef();
  const lockTimer = useRef();
  const hover = useRef({ inside: false, unlocked: false, x: 0, leftAt: 0 });
  const resetHover = () => {
    window.clearTimeout(unlockTimer.current);
    window.clearTimeout(lockTimer.current);
    hover.current = { inside: false, unlocked: false, x: 0, leftAt: 0 };
  };
  useEffect(() => () => resetHover(), [blankImage, p.id, p.images]);

  const imgs = useMemo(() => {
    const arr = Array.isArray(p.images) && p.images.length
      ? p.images
      : [p.primaryImageUrl || p.mainImageUrl || p.image].filter(Boolean).map((url) => ({ url }));
    if (!Array.isArray(arr)) return [];

    return arr
      .map((img, idx) => {
        if (typeof img === 'string') {
          return {
            url: img,
            thumb: idx === 0 ? p.thumbnailUrl || img : img,
          };
        }

        return {
          ...img,
          thumb: img.thumb || (idx === 0 ? p.thumbnailUrl || img.url : img.url),
        };
      })
      .filter((img) => img?.url);
  }, [p.images, p.image, p.thumbnailUrl]);

  const imageIndex = imgs.length ? ((page % imgs.length) + imgs.length) % imgs.length : 0;

  const openAdminEditor = async () => {
    if (isLoadingEditor) return;
    setIsLoadingEditor(true);
    try {
      // Catalog cards intentionally contain a compact public payload. The
      // admin editor needs the complete staff record, including inventory,
      // RFID placement, SEO and variant data.
      const fullProduct = await adminCatalogApi.getProduct(p.id);
      openEditor({ product: fullProduct });
    } catch (error) {
      console.error('Učitavanje artikla za izmenu nije uspelo:', error);
      alert(translateText('Artikal nije moguće učitati za izmenu. Pokušajte ponovo.'));
    } finally {
      setIsLoadingEditor(false);
    }
  };

  const paginate = (newDirection) => {
    if (imgs.length <= 1) return;
    setSwipeDirection(newDirection);
    setPage(previous => previous + newDirection);
  };

  const setIndex = (index) => {
    if (index === imageIndex) return;
    setSwipeDirection(0);
    setPage(index);
  };

  const selectFromHover = (element) => {
    const state = hover.current;
    if (!state.inside || !state.unlocked || !imgs.length) return;
    const { left, width } = element.getBoundingClientRect();
    if (!width) return;
    const progress = Math.max(0, Math.min(1, (state.x - left) / width));
    const index = Math.min(imgs.length - 1, Math.floor(progress * imgs.length));
    if (index !== imageIndex) setSwipeDirection(0);
    setPage(previous => previous === index ? previous : index);
  };
  const enterGallery = (event) => {
    if (!['mouse', 'pen'].includes(event.pointerType)) return;
    const state = hover.current;
    // Check elapsed time too, so a throttled background timer cannot extend
    // the half-second grace period beyond the requested duration.
    if (state.leftAt && Date.now() - state.leftAt >= 500) state.unlocked = false;
    window.clearTimeout(lockTimer.current);
    window.clearTimeout(unlockTimer.current);
    state.inside = true; state.x = event.clientX; state.leftAt = 0;
    const element = event.currentTarget;
    if (state.unlocked) { selectFromHover(element); return; }
    unlockTimer.current = window.setTimeout(() => {
      if (!hover.current.inside) return;
      hover.current.unlocked = true;
      selectFromHover(element);
    }, 200);
  };
  const moveGallery = (event) => {
    if (!['mouse', 'pen'].includes(event.pointerType)) return;
    hover.current.x = event.clientX;
    selectFromHover(event.currentTarget);
  };
  const leaveGallery = () => {
    window.clearTimeout(unlockTimer.current);
    window.clearTimeout(lockTimer.current);
    hover.current.inside = false;
    hover.current.leftAt = Date.now();
    lockTimer.current = window.setTimeout(() => {
      if (!hover.current.inside) hover.current.unlocked = false;
    }, 500);
  };

  const showSliderControls = imgs.length > 1;
  const imageAlt =
    `${p.brand || ''} ${p.name || ''}`.trim() || p.name || 'Proizvod';
  const activeImage = imgs[imageIndex];
  const firstImageThumb = p.thumbnailUrl || imgs[0]?.thumb;
  const activeImageSrc =
    imageIndex === 0
      ? firstImageThumb || activeImage?.url || p.mainImageUrl || p.image
      : activeImage?.url || p.mainImageUrl || p.image;

  // Admin check
  const isAdmin = useMemo(() => isAdminEmail(user?.email), [user?.email]);
  // Catalog contributors get the same product-card editing tools as admins,
  // while the API still limits them to products they are allowed to edit.
  const canManageCatalog = Boolean(staffReady);
  const canDeleteProduct = isAdmin;
  const marketingFlags = Array.isArray(p.marketingFlags) ? p.marketingFlags : [];
  const flagLabels = { new: 'Novo', popular: 'Popularno', recommended: 'Preporučeno' };

  const toggleMarketingFlag = async (flag) => {
    try {
      const nextFlags = marketingFlags.includes(flag)
        ? marketingFlags.filter((currentFlag) => currentFlag !== flag)
        : [...marketingFlags, flag];
      await saveProduct({ id: p.id, marketingFlags: nextFlags });
      flash('Uspeh', `Oznaka ${flagLabels[flag]} je sačuvana.`, 'success');
      setIsFlagMenuOpen(false);
    } catch (error) {
      console.error(error);
      flash('Greška', 'Nije uspelo menjanje oznake.', 'error');
    }
  };

  // Handleri
  const addToCart = () => {
    const firstImage = imgs?.[0];
    dispatch({
      type: 'ADD',
      item: {
        id: p.id,
        productId: p.productId || p.id,
        variantId: p.variantId || p.variants?.[0]?.id,
        name: p.name,
        price: sellingPrice(p),
        image: firstImage?.url ?? p.mainImageUrl ?? p.image,
        thumb:
          firstImage?.thumb ?? p.thumbnailUrl ?? firstImage?.url ?? p.image,
        brand: p.brand,
        slug: p.slug,
      },
    });
    flash('Dodato u korpu', `${p.name} je u vašoj korpi.`, 'cart');
  };

  // --- ADMIN FUNKCIJE ---
  const toggleNovo = async () => {
    try {
      await saveProduct({ id: p.id, novo: !p.novo });
      flash(
        'Uspeh',
        `Status 'Novo' je ${!p.novo ? 'uključen' : 'isključen'}.`,
        'success',
      );
    } catch (error) {
      console.error(error);
      flash('Greška', 'Nije uspelo menjanje statusa.', 'error');
    }
  };

  // NOVA FUNKCIJA: Toggle Vidljivosti
  const toggleVisibility = async () => {
    try {
      // Ako je undefined, podrazumeva se da je vidljiv (true)
      const currentStatus = p.isVisible !== false;
      await saveProduct({ id: p.id, isVisible: !currentStatus });
      flash(
        'Uspeh',
        `Proizvod je sada ${!currentStatus ? 'vidljiv' : 'sakriven'}.`,
        'success',
      );
    } catch (error) {
      console.error(error);
      flash('Greška', 'Nije uspelo menjanje vidljivosti.', 'error');
    }
  };

  const handleDelete = async () => {
    if (deleteId) {
      try {
        await deleteProduct(deleteId);
        flash('Obrisano', 'Proizvod je trajno uklonjen.', 'success');
      } catch (error) {
        console.error(error);
        flash('Greška', 'Nije uspelo brisanje.', 'error');
      } finally {
        setDeleteId(null);
      }
    }
  };

  return (
    <>
      <motion.div
        className={`product-card card relative overflow-hidden max-w-full md:max-w-full w-full bg-white dark:bg-zinc-900 rounded-2xl shadow-sm hover:shadow-md transition-shadow ${
          p.isVisible === false ? 'opacity-75 grayscale-[0.5]' : ''
        }`}
        initial={false}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
      >
        {/* Marketinške oznake proizvoda */}
        {marketingFlags.length > 0 && (
          <div className="pointer-events-none absolute left-2 top-2 z-20 flex flex-wrap gap-1.5">
            {marketingFlags.includes('new') && (
              <motion.span
                initial={false}
                animate={{ scale: 1, opacity: 1 }}
                className="rounded-full bg-red-600 px-3 py-1 text-xs font-bold tracking-wide text-white shadow-sm"
              >{translateText("NOVO")}</motion.span>
            )}
            {marketingFlags.includes('popular') && (
              <motion.span
                initial={false}
                animate={{ scale: 1, opacity: 1 }}
                className="rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-semibold tracking-wide text-zinc-800 shadow-sm"
              >{translateText("POPULARNO")}</motion.span>
            )}
            {marketingFlags.includes('recommended') && (
              <motion.span
                initial={false}
                animate={{ scale: 1, opacity: 1 }}
                className="rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-semibold tracking-wide text-zinc-800 shadow-sm"
              >{translateText("PREPORUČENO")}</motion.span>
            )}
          </div>
        )}

        {/* Indikator da je proizvod SAKRIVEN (vidljiv adminu) */}
        {p.isVisible === false && (
          <div className="pointer-events-none absolute right-2 top-2 z-20">
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="rounded-full p-2 backdrop-blur-xl 
              bg-black/60 text-white border border-white/20 shadow-sm"
              title={translateText("Proizvod je sakriven")}
            >
              <EyeOff size={14} />
            </motion.div>
          </div>
        )}

        {/* Slider */}
        <div className={`product-card__media relative ${isEyewear ? 'aspect-square' : 'aspect-4/5'} w-full overflow-hidden bg-white`}>
          <AnimatePresence initial={false} custom={swipeDirection}>
          <motion.div
            key={swipeDirection ? `swipe:${page}` : 'hover'}
            custom={swipeDirection}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={swipeDirection ? { type: 'spring', stiffness: 320, damping: 32, mass: 0.7 } : { duration: 0 }}
            style={{ touchAction: 'pan-y' }}
            drag={showSliderControls ? 'x' : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={1}
            onDragEnd={(e, { offset, velocity }) => {
              const swipe = swipePower(offset.x, velocity.x);
              if (swipe < -swipeConfidenceThreshold) paginate(1);
              else if (swipe > swipeConfidenceThreshold) paginate(-1);
            }}
            className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
          >
            <Link
              to={productHref || `/product/${p.slug}`}
              {...productLinkEvents}
              className="block w-full h-full"
              draggable={false}
            >
              {!blankImage && <CatalogCardImage
                src={activeImageSrc}
                srcSet={catalogImageSrcSet(activeImage)}
                sizes={CATALOG_IMAGE_SIZES}
                priority={priority}
                thumbSrc={
                  imageIndex === 0
                    ? p.thumbnailUrl || imgs[imageIndex]?.thumb
                    : imgs[imageIndex]?.thumb
                }
                alt={translateText(imageAlt)}
                draggable={false}
                className={`w-full h-full pointer-events-none ${isEyewear ? 'object-contain p-3' : 'object-cover'}`}
              />}
            </Link>
          </motion.div>
          </AnimatePresence>

          <LayoutGroup>
            <div className="slider-dots absolute inset-x-0 bottom-0 px-3 pb-3 pt-2 pointer-events-none">
              <div
                className="catalog-image-dots-wrap pointer-events-auto"
                style={{ '--gallery-dot-count': imgs.length }}
              >
                {imgs.length > 1 && (
                  <div
                    className="catalog-image-dots"
                    onPointerEnter={enterGallery}
                    onPointerMove={moveGallery}
                    onPointerLeave={leaveGallery}
                    onPointerCancel={resetHover}
                    role="tablist"
                    aria-label={translateText(`Galerija slika proizvoda ${p.name}`)}
                  >
                    {imgs.map((_, idx) => {
                      const active = idx === imageIndex;
                      return (
                        <motion.button
                          key={idx}
                          type="button"
                          onFocus={() => setIndex(idx)}
                          tabIndex={active ? 0 : -1}
                          onKeyDown={event => {
                            const target = event.key === 'ArrowRight' ? (idx + 1) % imgs.length
                              : event.key === 'ArrowLeft' ? (idx - 1 + imgs.length) % imgs.length
                                : event.key === 'Home' ? 0 : event.key === 'End' ? imgs.length - 1 : null;
                            if (target === null) return;
                            event.preventDefault();
                            event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[target]?.focus();
                          }}
                          onClick={(e) => {
                            e.preventDefault();
                            setIndex(idx);
                          }}
                          className={`catalog-image-dot${active ? ' is-active' : ''}`}
                          aria-label={translateText(`Prikaži sliku ${idx + 1} od ${imgs.length}`)}
                          aria-selected={active}
                          role="tab"
                        >
                          {active && (
                            <motion.span
                              layoutId={`catalog-image-cursor-${p.id}`}
                              className="catalog-image-dot__liquid"
                              transition={{ type: 'spring', stiffness: 520, damping: 34, mass: 0.55 }}
                            />
                          )}
                          <span className="catalog-image-dot__core" />
                        </motion.button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </LayoutGroup>
        </div>

        <div className="product-card__body relative bg-zinc-100 z-10 p-4">
          <div className="flex justify-between items-start mb-1 gap-2">
            <div className="product-card__brand text-xs uppercase tracking-wider text-zinc-500 flex-1 min-w-0 truncate pt-1">
              {translateText(p.brand)}
            </div>
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleWishlist({
                  id: p.id,
                  variantId: p.variantId,
                  name: p.name,
                  price: sellingPrice(p),
                  image: imgs?.[0]?.url ?? p.mainImageUrl ?? p.image,
                  thumb:
                    imgs?.[0]?.thumb ??
                    p.thumbnailUrl ??
                    imgs?.[0]?.url ??
                    p.image,
                  brand: p.brand,
                  slug: p.slug,
                });
              }}
              className="p-1.5 rounded-full hover:bg-zinc-200 transition-colors text-zinc-400 hover:text-zinc-600 -mr-1"
              title={translateText(isLiked ? 'Ukloni iz želja' : 'Dodaj u želje')}
            >
              <Heart
                size={18}
                className={isLiked ? 'fill-red-500 text-red-500' : ''}
              />
            </button>
          </div>

          <div className="product-card__name font-bold text-lg text-zinc-800 mb-1 leading-tight">
            <Link
              to={productHref || `/product/${p.slug}`}
              {...productLinkEvents}
              className="hover:text-blue-600 transition-colors"
            >
              {translateText(p.name)}
            </Link>
          </div>

          <div className="product-card__footer">
            <div className="product-card__price text-zinc-900 dark:text-white font-medium">
              {p._catalogStale && <small className="block">{translateText('Poslednja poznata cena · čeka potvrdu')}</small>}
              {money(sellingPrice(p))}
            </div>

            {showPurchase && <button
              className="product-card__btn w-full py-2 bg-neutral-300 text-neutral-900 rounded-lg font-medium text-sm hover:bg-neutral-400 transition-all hover:shadow-md active:scale-95"
              disabled={p._catalogStale === true || isProcurementUnavailable(p)}
              onClick={addToCart}
            >{translateText("Dodaj u korpu")}</button>}
          </div>

          {/* --- ADMIN KONTROLE NA KARTICI --- */}
          {canManageCatalog && (
            <div className={`mt-3 pt-3 border-t border-zinc-200 dark:border-zinc-700 grid gap-2 ${isFlagMenuOpen ? 'grid-cols-3' : canDeleteProduct ? 'grid-cols-4' : 'grid-cols-3'}`}>
              {isFlagMenuOpen ? (
                <>
                  {Object.entries(flagLabels).map(([flag, label]) => (
                    <button
                      key={flag}
                      disabled={p._catalogStale === true}
                      onClick={() => toggleMarketingFlag(flag)}
                      className={`rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
                        marketingFlags.includes(flag)
                          ? flag === 'new'
                            ? 'bg-red-600 text-white'
                            : 'bg-zinc-800 text-white'
                          : 'border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
                      }`}
                      title={translateText(`${marketingFlags.includes(flag) ? 'Ukloni' : 'Dodaj'} oznaku ${label}`)}
                    >
                      {translateText(label)}
                    </button>
                  ))}
                </>
              ) : (
                <>
              {/* 1. Oznake proizvoda */}
              <button
                disabled={p._catalogStale === true}
                onClick={() => {
                  setIsFlagMenuOpen((open) => !open);
                }}
                className={`flex items-center justify-center p-2 rounded-lg transition-colors ${
                  marketingFlags.length > 0
                    ? 'bg-yellow-100 text-yellow-700 border border-yellow-200'
                    : 'bg-zinc-100 text-zinc-500 border border-zinc-200 hover:bg-yellow-50 hover:text-yellow-600'
                }`}
                title={translateText("Označi kao Novo")}
              >
                <Star size={16} fill={marketingFlags.length ? 'currentColor' : 'none'} />
              </button>

              {/* 2. Toggle Vidljivosti (NOVO DUGME) */}
              <button
                disabled={p._catalogStale === true}
                onClick={toggleVisibility}
                className={`flex items-center justify-center p-2 rounded-lg transition-colors ${
                  p.isVisible === false
                    ? 'bg-zinc-200 text-zinc-500 border border-zinc-300' // Stil kad je sakriven
                    : 'bg-emerald-50 text-emerald-600 border border-emerald-200 hover:bg-emerald-100' // Stil kad je vidljiv
                }`}
                title={
                  translateText(p.isVisible === false ? 'Prikaži proizvod' : 'Sakrij proizvod')
                }
              >
                {p.isVisible === false ? (
                  <EyeOff size={16} />
                ) : (
                  <Eye size={16} />
                )}
              </button>

              {/* 3. Izmeni */}
              <button
                onClick={() => void openAdminEditor()}
                disabled={isLoadingEditor || p._catalogStale === true}
                className="flex items-center justify-center p-2 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors"
                title={translateText(isLoadingEditor ? 'Učitavanje artikla…' : 'Izmeni')}
              >
                <Edit3 size={16} />
              </button>

              {/* 4. Obriši */}
              {canDeleteProduct && (
                <button
                  disabled={p._catalogStale === true}
                  onClick={() => setDeleteId(p.id)}
                  className="flex items-center justify-center p-2 rounded-lg bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 transition-colors"
                  title={translateText("Obriši")}
                >
                  <Trash2 size={16} />
                </button>
              )}
                </>
              )}
            </div>
          )}
        </div>
      </motion.div>
      {/* Modali */}
      {translateText(editors)}

      <ConfirmModal
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
        title={translateText("Obriši proizvod?")}
        description={translateText("Ova akcija je nepovratna.")}
        confirmText="Obriši"
        isDanger={true}
      />
    </>
  );
}

export default memo(ProductCard);
