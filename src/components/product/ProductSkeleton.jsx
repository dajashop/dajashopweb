import { useParams, useSearchParams } from 'react-router-dom';
import { useMemo } from 'react';
import { useAuth, useStaffCatalogScope } from '../../hooks/useAuth.js';
import { cachedSearchLayoutCard } from '../../hooks/useCatalogSearch.js';
import { useStorefront } from '../../localization/StorefrontContext.jsx';
import { cachedLayoutCard, cachedResource } from '../../services/catalogResourceCache.js';
import { productResourceKey } from '../../services/products.js';
import { isAdminEmail } from '../../services/dajaPlatform.js';
import ProductLayout from './ProductLayout.jsx';
import ProductGallery from './ProductGallery.jsx';
import ProductHeader from './ProductHeader.jsx';
import ProductActionButtons from './ProductActionButtons.jsx';
import ProductVariants from './ProductVariants.jsx';
import BatteryQuantityChoice from './BatteryQuantityChoice.jsx';
import '../LoadingSkeletons.css';

export default function ProductSkeleton() {
  const { t } = useStorefront();
  const { slug } = useParams();
  const [params] = useSearchParams();
  const variant = params.get('variant');
  const { user, staffReady } = useAuth();
  const staffScope = useStaffCatalogScope();
  const includeAdmin = Boolean(staffScope && isAdminEmail(user?.email));
  const product = useMemo(() => cachedResource(productResourceKey(slug, staffScope, variant))
    || (staffScope && cachedResource(productResourceKey(slug, null, variant)))
    || cachedLayoutCard(slug, variant, includeAdmin)
    || cachedSearchLayoutCard(slug, variant, staffScope)
    || { brand: '••••••', name: slug.replace(/-/g, ' '), price: 12345, sku: '••••••••' },
  [slug, staffScope, variant, includeAdmin]);
  const variants = product.variantGroup || cachedResource(`variants:${slug}`);

  return (
    <div className="product-page-wrapper product-skeleton" role="status" aria-label={t('Učitavanje proizvoda')}>
      <span className="sr-only">{t('Učitavanje proizvoda')}</span>
      <ProductLayout product={product} gallery={<ProductGallery product={product} loading />} loading>
        <ProductHeader product={product} adminTools={staffReady ? <div className="product-admin-tools" /> : null} />
        <ProductVariants product={product} relatedVariants={variants?.items} loading />
        <BatteryQuantityChoice product={product} quantity={1} />
        <div className="product-actions"><ProductActionButtons product={product} /></div>
      </ProductLayout>
    </div>
  );
}
