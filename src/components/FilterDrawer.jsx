import { useStorefront } from '../localization/StorefrontContext.jsx';
import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import './FilterDrawer.css';
import { useCatalogParams as useSearchParams } from '../context/CatalogParams.jsx';
import Filters from './Filters';
import useFilterTriggerMotion from '../hooks/useFilterTriggerMotion.js';

function useActiveCount() {
  const [sp] = useSearchParams();
  return useMemo(
    () =>
      sp.getAll('brand').length +
      sp.getAll('gender').length +
      sp.getAll('category').length +
      (sp.get('min') || sp.get('max') ? 1 : 0) +
      [...new Set(sp.keys())].filter(key => /^cf_(?!min_|max_)/.test(key)).reduce((total, key) => total + sp.getAll(key).length, 0) +
      new Set([...sp.keys()].filter(key => /^cf_(min|max)_/.test(key)).map(key => key.replace(/^cf_(min|max)_/, ''))).size,
    [sp],
  );
}

function useLockBody(isLocked) {
  useEffect(() => {
    if (!isLocked) return;
    const html = document.documentElement;
    const body = document.body;
    const scrollY = window.scrollY;
    const { position, top, width, overflow } = body.style;
    const { overscrollBehavior, height } = html.style;
    Object.assign(body.style, { position: 'fixed', top: `-${scrollY}px`, width: '100%', overflow: 'hidden' });
    Object.assign(html.style, { overscrollBehavior: 'none', height: '100%' });
    return () => {
      Object.assign(body.style, { position, top, width, overflow });
      Object.assign(html.style, { overscrollBehavior, height });
      window.scrollTo({ top: scrollY, behavior: 'instant' });
    };
  }, [isLocked]);
}

function useHeaderOffset(active) {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    const findHeader = () =>
      document.querySelector('[data-site-header]') ||
      document.querySelector('header') ||
      document.querySelector('.header');

    const setVar = () => {
      const h = findHeader();
      const mobileNav = window.matchMedia('(max-width: 768px)').matches
        && h?.parentElement?.hasAttribute('data-mobile-search') ? h.querySelector('.navbar') : null;
      const edge = mobileNav || h;
      const px = Math.max(0, Math.round(edge?.getBoundingClientRect().bottom ?? 0));
      root.style.setProperty('--header-h', px + 'px');
    };

    setVar();
    const onResize = () => setVar();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    let mo;
    const hdr = findHeader();
    if (hdr && 'ResizeObserver' in window) {
      mo = new ResizeObserver(() => setVar());
      mo.observe(hdr);
    }
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      if (mo) mo.disconnect();
    };
  }, [active]);
}

export default function FilterDrawer({ className = '', endSlot, endMarker, scrollKey, products, department, fixedGender, configuration, serverFacets, facetsPending = false, configurationLoading, configurationError }) {
  const { t: translateText } = useStorefront();

  const [open, setOpen] = useState(false);
  const activeCount = useActiveCount();

  const topRef = useRef(null);
  const floatingRef = useRef(null);
  const fixedAnchorRef = useRef(null);
  const openerRef = useRef(null);

  useLockBody(open);
  useHeaderOffset(open);
  useFilterTriggerMotion({ endSlot, endMarker, topRef, floatingRef, fixedAnchorRef, scrollKey });

  useEffect(() => {
    if (!open) {
      if (openerRef.current) {
        const opener = openerRef.current.closest('[inert]') ? floatingRef.current : openerRef.current;
        opener?.focus({ preventScroll: true });
        openerRef.current = null;
      }
      return;
    }
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const setInitialFocus = useCallback((node) => {
    node?.querySelector('.fd-close')?.focus({ preventScroll: true });
  }, []);

  const renderTrigger = (ref, extraClass = '') => (
    <button
      ref={ref}
      type="button"
      className={`fd-trigger ${className} ${extraClass}`}
      onClick={event => {
        openerRef.current = event.currentTarget;
        setOpen(true);
      }}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls="filter-drawer"
    >
      <span className="fd-trigger-content">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M3 5h18M6 12h12M10 19h4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        <span>{translateText("Filteri")}</span>
        {activeCount > 0 && (
          <span className="fd-badge" aria-label={translateText(`${activeCount} aktivno`)}>
            {translateText(activeCount)}
          </span>
        )}
      </span>
    </button>
  );

  return (
    <>
      <span className="fd-origin">{renderTrigger(topRef)}</span>
      {endSlot && createPortal(renderTrigger(floatingRef, 'fd-fab'), endSlot)}
      <span ref={fixedAnchorRef} className="fd-floating-anchor" aria-hidden="true" />

      {open && (
        <div
          className="fd-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={translateText("Filteri")}
          id="filter-drawer"
          onClick={(e) => {
            if (e.target.classList.contains('fd-overlay')) setOpen(false);
          }}
        >
          <div className="fd-sheet" ref={setInitialFocus}>
            <div className="fd-topbar">
              <button
                type="button"
                className="fd-close"
                onClick={() => setOpen(false)}
                aria-label={translateText("Zatvori filtere")}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    d="M6 6l12 12M18 6L6 18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
                <span>{translateText("Zatvori")}</span>
              </button>
              <div className="fd-title">
                <span>{translateText("Filteri")}</span>
                {activeCount > 0 && (
                  <span className="fd-badge">{translateText(activeCount)}</span>
                )}
              </div>
            </div>

            <div className={`fd-content${department === 'daljinski' ? ' fd-content--remote' : ''}`}>
              {/* PROSLEĐUJEMO onClose funkciju */}
              <Filters department={department} products={products} fixedGender={fixedGender} configuration={configuration} serverFacets={serverFacets} facetsPending={facetsPending} configurationLoading={configurationLoading} configurationError={configurationError} onClose={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
