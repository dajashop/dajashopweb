import ProductFeatures from './ProductFeatures.jsx';
import ProductSpecs from './ProductSpecs.jsx';
import ProductTabs from './ProductTabs.jsx';
import ProductTrust from './ProductTrust.jsx';
import { visibleProductFeatures } from '../../utils/catalogPresentation.js';
import '../../pages/Product.css';

export default function ProductLayout({ product, gallery, reviews, children, loading = false }) {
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
