import ProductFeatures from './ProductFeatures.jsx';
import ProductSpecs from './ProductSpecs.jsx';
import ProductTabs from './ProductTabs.jsx';
import ProductTrust from './ProductTrust.jsx';
import CasioProductLayout from './CasioProductLayout.jsx';
import { visibleProductFeatures } from '../../utils/catalogPresentation.js';
import '../../pages/Product.css';

export default function ProductLayout({ product, gallery, reviews, children, loading = false }) {
  const department = product.department?.slug || product.department;
  const brand = product.brand?.name || product.brand || product.brand_name;
  if (String(brand || '').trim().toLowerCase() === 'casio' && (!department || department === 'satovi')) {
    return (
      <CasioProductLayout key={product.id || product.slug} product={product} gallery={gallery} reviews={reviews} loading={loading}>
        {children}
      </CasioProductLayout>
    );
  }
  const hasFeatures = visibleProductFeatures(product.features).length > 0;
  const tabs = <ProductTabs product={product} hideSpecs={!hasFeatures} reviews={reviews} />;

  return (
    <div className="product product-layout" aria-hidden={loading || undefined} inert={loading || undefined}>
      <div className="product__info">
        {children}
        <div className="mobile-trust"><ProductTrust /></div>
        <div className="mobile-only-tabs">{tabs}</div>
        {hasFeatures ? <ProductFeatures product={product} /> : <ProductSpecs product={product} />}
      </div>
      <div className="product__gallery-container">
        {gallery}
        <div className="desktop-trust"><ProductTrust /></div>
        <div className="desktop-only-tabs">{tabs}</div>
      </div>
    </div>
  );
}
