import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import ProductFeatures from './ProductFeatures.jsx';
import ProductSpecs from './ProductSpecs.jsx';
import ProductTabs from './ProductTabs.jsx';
import ProductTrust from './ProductTrust.jsx';
import { visibleProductFeatures } from '../../utils/catalogPresentation.js';
import { casioWatchDetails } from '../../utils/casioWatchDetails.js';
import '../../pages/Product.css';

function highlightAfterScroll(list) {
  let timer;
  function stopWaiting() {
    window.clearTimeout(timer);
    document.removeEventListener('scroll', schedule);
    document.removeEventListener('scrollend', highlight);
  }
  function clearHighlight() {
    stopWaiting();
    delete list.dataset.functionHighlight;
  }
  function highlight() {
    stopWaiting();
    if (!list.isConnected) return;
    list.dataset.functionHighlight = '';
    timer = window.setTimeout(clearHighlight, 2000);
  }
  function schedule() {
    window.clearTimeout(timer);
    timer = window.setTimeout(highlight, 180);
  }
  document.addEventListener('scroll', schedule, { passive: true });
  document.addEventListener('scrollend', highlight);
  // Also handle browsers without scrollend and links whose destination is already in place.
  schedule();
  return clearHighlight;
}

export default function ProductLayout({ product, gallery, reviews, children, loading = false }) {
  const layout = useRef(null);
  const clearHighlight = useRef(null);
  const [selection, setSelection] = useState(null);
  const productKey = product.id || product.slug;
  useEffect(() => () => {
    clearHighlight.current?.();
    clearHighlight.current = null;
  }, [productKey]);
  const selectedTab = selection && selection.productKey === productKey ? selection.tab : 'desc';
  const setActiveTab = tab => {
    clearHighlight.current?.();
    clearHighlight.current = null;
    setSelection({ productKey, tab });
  };
  const casio = casioWatchDetails(product);
  const hasSideFeatures = !casio && visibleProductFeatures(product.features).length > 0;
  const tabs = <ProductTabs product={product} hideSpecs={!hasSideFeatures} reviews={reviews} functions={casio?.functions}
    selectedTab={selectedTab} setActiveTab={setActiveTab} onShowFunctions={() => showFunction()} />;

  function showFunction(index) {
    flushSync(() => setActiveTab('functions'));
    const tab = Array.from(layout.current.querySelectorAll('[data-functions-tab]')).find(element => element.getClientRects().length > 0);
    const panel = tab?.closest('.product-tabs-container');
    const list = panel?.querySelector('.features-list');
    const first = list?.querySelector('[data-function-index="0"]');
    if (!first) return;
    const selected = index == null ? null : list.querySelector(`[data-function-index="${index}"]`);
    (selected || tab).focus({ preventScroll: true });

    const viewportHeight = document.documentElement.clientHeight;
    const headerBottom = document.querySelector('[data-site-header]')?.getBoundingClientRect().bottom || 0;
    const firstTop = first.getBoundingClientRect().top;
    const tabSpace = firstTop - tab.getBoundingClientRect().top;
    const listStart = Math.max(viewportHeight * 0.2, headerBottom + tabSpace + 8);
    let scrollBy = firstTop - listStart;
    if (selected) {
      const { top, height } = selected.getBoundingClientRect();
      // Early entries use the list start. Deeper entries scroll further to the screen center.
      scrollBy = Math.max(scrollBy, top + height / 2 - viewportHeight / 2);
    }
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    clearHighlight.current = highlightAfterScroll(list);
    window.scrollTo({ top: window.scrollY + scrollBy, behavior: reduceMotion ? 'instant' : 'smooth' });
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
