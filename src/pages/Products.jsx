import { useStorefront } from '../localization/StorefrontContext.jsx';
import { productSeoDescription } from '../utils/productSeoDescription.js';
import React, { lazy, useEffect, useMemo, useRef, useState } from 'react';
import './Product.css';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useCart } from '../hooks/useCart.js';
import { useFlash } from '../hooks/useFlash.js';
import { useWishlist } from '../context/WishlistProvider.jsx';
import { ProductSkeleton } from '../components/LoadingSkeletons.jsx';
import useProduct from '../hooks/useProduct.js';
import useRelatedProducts from '../hooks/useRelatedProducts.js';
import useProductVariantGroup from '../hooks/useProductVariantGroup.js';

// Import komponenti
import ProductGallery from '../components/product/ProductGallery.jsx';
import ProductHeader from '../components/product/ProductHeader.jsx';
import ClientOnly from '../components/ClientOnly.jsx';
const ProductAdminTools = import.meta.env.SSR ? () => null : lazy(() => import('../components/product/ProductAdminTools.jsx'));
import { useAuth } from '../hooks/useAuth.js';
import ProductVariants from '../components/product/ProductVariants.jsx';
import BatteryQuantityChoice from '../components/product/BatteryQuantityChoice.jsx';
import { batteryQuantityOptions, batteryPurchaseView } from '../utils/batteryPackaging.js';
import ProductActions from '../components/product/ProductActions.jsx';
import ProductFeatures from '../components/product/ProductFeatures.jsx';
import ProductTabs from '../components/product/ProductTabs.jsx';
import ProductTrust from '../components/product/ProductTrust.jsx';
import RelatedProducts from '../components/product/RelatedProducts.jsx';
// [NOVO] Import nove komponente
import ProductSpecs from '../components/product/ProductSpecs.jsx';
import SEOHead from '../components/seo/SEOHead.jsx';
import ProductJsonLd from '../components/seo/ProductJsonLd.jsx';
import { productShareImage } from '../utils/productSeoImage.js';
import { isProcurementUnavailable } from '../utils/productAvailability.js';
import BreadcrumbJsonLd from '../components/seo/BreadcrumbJsonLd.jsx';
import { seoConfig } from '../config/seo.js';
import { visibleProductFeatures } from '../utils/catalogPresentation.js';
import PageStatus from './PageStatus.jsx';
import { prepareProductVariant } from '../services/products.js';

const DEPARTMENT_LABELS = {
  satovi: 'Ručni Satovi',
  daljinski: 'Daljinski Upravljači',
  baterije: 'Baterije & Oprema',
  naocare: 'Naočare za sunce',
};

const DEPARTMENT_PATHS = {
  satovi: '/catalog',
  daljinski: '/daljinski',
  baterije: '/baterije',
  naocare: '/naocare',
};

export default function Product() {
  const { t: translateText, language } = useStorefront();

  const { slug } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const variant = searchParams.get('variant') || undefined;
  const { product: p, loading, error, updateProduct } = useProduct(slug, variant);
  const { staffReady } = useAuth();
  const relatedAnchor = useRef(null);
  const [relatedSlug, setRelatedSlug] = useState(null);
  const relatedProducts = useRelatedProducts(slug, Boolean(p?.id) && relatedSlug === slug);
  useEffect(() => {
    if (!p?.id || !relatedAnchor.current) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setRelatedSlug(slug);
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setRelatedSlug(slug);
      observer.disconnect();
    }, { rootMargin: '450px 0px' });
    observer.observe(relatedAnchor.current);
    return () => observer.disconnect();
  }, [slug, p?.id]);
  const { items: cartItems = [], dispatch } = useCart();
  const { flash } = useFlash();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const isLiked = p ? isInWishlist(p.id) : false;
  const selection = useRef(null);
  const [pendingSlug, setPendingSlug] = useState(null);
  const [batteryQuantity, setBatteryQuantity] = useState(1);
  useEffect(() => setBatteryQuantity(1), [p?.id]);

  // Cancel an unfinished selection on navigation or catalog/group changes.
  useEffect(() => {
    const cancel = () => {
      selection.current?.abort();
      selection.current = null;
      setPendingSlug(null);
    };
    const events = ['daja:products-changed', 'daja:variant-groups-changed', 'daja:filters-changed'];
    events.forEach(event => window.addEventListener(event, cancel));
    return () => {
      cancel();
      events.forEach(event => window.removeEventListener(event, cancel));
    };
  }, [slug]);

  useEffect(() => {
    if (p?.redirectTo) navigate(p.redirectTo, { replace: true });
  }, [navigate, p?.redirectTo]);

  const { items: relatedVariants, groupId: variantGroupId, retry, retrying } = useProductVariantGroup(slug, p);

  const selectVariant = async (variant) => {
    selection.current?.abort();
    const controller = new AbortController();
    selection.current = controller;
    setPendingSlug(variant.slug);
    try {
      const next = await prepareProductVariant(variant.slug, { signal: controller.signal });
      if (controller.signal.aborted || selection.current !== controller) return;
      if (!next?.id || next.redirectTo) throw new Error('Variant unavailable');
      navigate(`/product/${variant.slug}`, { replace: true, state: { variantTransition: true } });
    } catch (error) {
      if (error.name !== 'AbortError' && selection.current === controller) {
        flash('Varijanta nije učitana', 'Pokušajte ponovo. Prethodni model je i dalje izabran.', 'error');
      }
    } finally {
      if (selection.current === controller) {
        selection.current = null;
        setPendingSlug(null);
      }
    }
  };

  // --- [LOGIKA] Da li proizvod ima unete funkcionalnosti? ---
  const hasFeatures = useMemo(() => {
    return visibleProductFeatures(p?.features).length > 0;
  }, [p]);

  if (loading) return <><SEOHead title={translateText("Proizvod")} keywords="" defer={false} /><ProductSkeleton /></>;
  if (error || !p)
    return <PageStatus status={error && error.status !== 404 ? 503 : 404} />;
  if (p.redirectTo) return (
    <div className="container product-loading">
      <SEOHead title={translateText("Proizvod")} keywords="" defer={false} />
      <p role="status">{translateText("Preusmeravanje...")}</p>
    </div>
  );

  const stalePrice = p._catalogStale === true;
  const siteRoot = seoConfig.siteUrl.replace(/\/$/, '');
  const productTitle = `${p.brand || ''} ${p.name || ''}`.trim();
  const seoTitle = (language === 'en' ? p.attributes?._translations?.en?.metaTitle : p.seo?.metaTitle) || productTitle;
  const seoDescription = productSeoDescription(p, language);
  const seoKeywords = p.seo?.metaKeywords || undefined;
  const seoImage = productShareImage(p);
  const department = p.department || 'satovi';
  const departmentPath = DEPARTMENT_PATHS[department] || '/catalog';
  const departmentName = DEPARTMENT_LABELS[department] || 'Katalog';
  const batteryChoices = batteryQuantityOptions(p);
  const purchaseQuantity = batteryChoices.includes(batteryQuantity) ? batteryQuantity : 1;
  const purchaseView = batteryPurchaseView(p, purchaseQuantity);
  const batteryQuantityInCart = batteryChoices.length ? cartItems.filter(item => item.variantId === p.variantId || (item.productId || item.id) === p.id).reduce((sum, item) => sum + (Number(item.qty) || 0), 0) : 0;
  const insufficientBatteries = batteryChoices.length > 0 && Number(p.availability?.availableQuantity ?? p.availableQuantity ?? 0) < purchaseQuantity + batteryQuantityInCart;

  const handleAdd = () => {
    if (stalePrice || isProcurementUnavailable(p)) return;
    if (insufficientBatteries) {
      flash('Nedovoljna količina', 'Izaberite manju količinu baterija.', 'error');
      return;
    }
    dispatch({
      type: 'ADD',
      qty: purchaseQuantity,
      item: {
        id: p.id,
        productId: p.productId || p.id,
        variantId: p.variantId || p.variants?.[0]?.id,
        name: p.name,
        price: p.price,
        image: p.images?.[0]?.url || p.mainImageUrl || p.image,
        thumb:
          p.thumbnailUrl ||
          p.images?.[0]?.thumb ||
          p.images?.[0]?.url ||
          p.image,
        brand: p.brand,
        slug: p.slug,
      },
    });
    flash('Dodato', 'Proizvod je u korpi.', 'cart');
  };

  const handleWishlist = () => {
    toggleWishlist({
      id: p.id,
      variantId: p.variantId,
      name: p.name,
      price: p.price,
      image: p.images?.[0]?.url || p.mainImageUrl || p.image,
      thumb:
        p.thumbnailUrl || p.images?.[0]?.thumb || p.images?.[0]?.url || p.image,
      brand: p.brand,
      slug: p.slug,
    });
  };

  return (
    <div className="product-page-wrapper">
      <SEOHead
        defer={false}
        title={translateText(seoTitle)}
        description={translateText(seoDescription)}
        keywords={seoKeywords}
        image={seoImage}
        type="product"
        productPrice={!stalePrice && Number(p.price) > 0 ? p.price : undefined}
        url={`${siteRoot}/product/${p.slug}`}
      />
      {!stalePrice && <ProductJsonLd product={p} reviews={p.reviews || []} relatedVariants={relatedVariants} groupId={variantGroupId} />}
      <BreadcrumbJsonLd
        defer={false}
        items={[
          { name: departmentName, url: `${siteRoot}${departmentPath}` },
          { name: productTitle, url: `${siteRoot}/product/${p.slug}` },
        ]}
      />

      <div className="product product-layout">
        {/* DESNA KOLONA */}
        <div className="product__info">
          <ProductHeader product={purchaseView} adminTools={staffReady ? <ClientOnly><ProductAdminTools key={p.id} product={p}
            onUpdated={(patch) => {
              updateProduct(patch);
              if (patch.slug && patch.slug !== slug) navigate(`/product/${patch.slug}`, { replace: true });
            }}
            onDeleted={() => navigate(departmentPath, { replace: true })} /></ClientOnly> : null} />
          <ProductVariants product={p} relatedVariants={relatedVariants} onSelect={selectVariant} pendingSlug={pendingSlug}
            onRetry={retry} retrying={retrying} />
          <BatteryQuantityChoice product={p} quantity={purchaseQuantity} quantityInCart={batteryQuantityInCart} onChange={setBatteryQuantity} />

          <ProductActions
            key={p.id}
            product={purchaseView}
            disabled={stalePrice || insufficientBatteries || isProcurementUnavailable(p)}
            onAdd={handleAdd}
            onWishlist={handleWishlist}
            isLiked={isLiked}
          />

          <div className="mobile-trust">
            <ProductTrust department={p.department} />
          </div>
          {/* Tabovi (Mobilni) */}
          <div className="mobile-only-tabs">
            <ProductTabs product={p} hideSpecs={!hasFeatures} />
          </div>

          {/* --- GLAVNA LOGIKA PRIKAZA --- */}
          {hasFeatures ? (
            // 1. Ako IMA features -> Prikaži njih
            <ProductFeatures product={p} />
          ) : (
            // 2. Ako NEMA features -> Prikaži Specifikacije ovde (kao zamenu)
            <ProductSpecs product={p} />
          )}
          {/* ----------------------------- */}
        </div>

        {/* H1 and product information precede section headings in the document.
            CSS keeps the gallery in its existing position on desktop and mobile. */}
        <div className="product__gallery-container">
          <ProductGallery key={p.id} product={p} />
          <div className="desktop-trust">
            <ProductTrust department={p.department} />
          </div>
          <div className="desktop-only-tabs">
            <ProductTabs product={p} hideSpecs={!hasFeatures} />
          </div>
        </div>
      </div>

      <div className="container" ref={relatedAnchor}>
        <RelatedProducts currentProduct={p} allProducts={relatedProducts} />
      </div>
    </div>
  );
}
