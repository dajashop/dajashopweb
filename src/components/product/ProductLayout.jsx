import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import ProductFeatures from './ProductFeatures.jsx';
import ProductSpecs from './ProductSpecs.jsx';
import ProductTabs from './ProductTabs.jsx';
import ProductTrust from './ProductTrust.jsx';
import { visibleProductFeatures } from '../../utils/catalogPresentation.js';
import { casioWatchDetails } from '../../utils/casioWatchDetails.js';
import '../../pages/Product.css';

export default function ProductLayout({ product, gallery, reviews, children, loading = false }) {
  const layout = useRef(null);
  const [selection, setSelection] = useState(null);
  const productKey = product.id || product.slug;
  const selectedTab = selection && selection.productKey === productKey ? selection.tab : 'desc';
  const setActiveTab = tab => setSelection({ productKey, tab });
  const casio = casioWatchDetails(product);
  const hasSideFeatures = !casio && visibleProductFeatures(product.features).length > 0;
  const tabs = <ProductTabs product={product} hideSpecs={!hasSideFeatures} reviews={reviews} functions={casio?.functions}
    selectedTab={selectedTab} setActiveTab={setActiveTab} />;

  function showFunction(index) {
    flushSync(() => setActiveTab('functions'));
    const selector = index == null ? '[data-functions-tab]' : `[data-function-index="${index}"]`;
    const row = Array.from(layout.current.querySelectorAll(selector)).find(element => element.getClientRects().length > 0);
    if (!row) return;
    row.focus({ preventScroll: true });
    const { top, bottom } = row.getBoundingClientRect();
    const headerClearance = parseFloat(getComputedStyle(row).scrollMarginTop) || 0;
    if (top < headerClearance || bottom > window.innerHeight) {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      row.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'center', inline: 'nearest' });
    }
  }

  return (
    <div ref={layout} className="product product-layout" aria-hidden={loading || undefined} inert={loading || undefined}>
      <div className="product__info">
        {children}
        <div className="mobile-trust"><ProductTrust /></div>
        <div className="mobile-only-tabs">{tabs}</div>
        {hasSideFeatures ? <ProductFeatures product={product} /> : <ProductSpecs product={product} groups={casio?.groups} onShowFunction={casio ? showFunction : undefined} />}
      </div>
      <div className="product__gallery-container">
        {gallery}
        <div className="desktop-trust"><ProductTrust /></div>
        <div className="desktop-only-tabs">{tabs}</div>
      </div>
    </div>
  );
}
