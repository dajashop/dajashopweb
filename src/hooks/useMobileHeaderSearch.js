import { useLayoutEffect } from 'react';

const MOBILE_HEADER = '(max-width: 768px)';
const EXPAND_NEAR_TOP = 54;
const COLLAPSE_AFTER = 72;
const SCROLL_DOWN = 16;
const SCROLL_UP = 12;
const COMPACT_LABEL_INSETS = 40; // Icon space and trailing padding.
const BRAND_SETTLE_DELAY = 120;

function trackBrandNavigation(sticky, nav) {
  let progress = 0;
  let settling = false;
  let touching = false;
  let settleTimer;

  const clampProgress = (value) => Math.max(0, Math.min(1, value));

  function render(next, animate) {
    progress = next;
    settling = animate;
    sticky.style.setProperty('--header-brands-progress', next);
    sticky.toggleAttribute('data-brands-settling', animate);
    sticky.toggleAttribute('data-brands-hidden', next === 1);
  }

  function settle() {
    window.clearTimeout(settleTimer);
    if (progress > 0 && progress < 1) render(progress < 0.5 ? 0 : 1, true);
  }

  function scheduleSettle() {
    window.clearTimeout(settleTimer);
    if (!touching && progress > 0 && progress < 1) {
      settleTimer = window.setTimeout(settle, BRAND_SETTLE_DELAY);
    }
  }

  function onTouchStart() {
    touching = true;
    window.clearTimeout(settleTimer);
  }

  function onTouchEnd(event) {
    touching = event.touches.length > 0;
    scheduleSettle();
  }

  function update(depth, delta) {
    if (depth <= EXPAND_NEAR_TOP) {
      if (depth === 0 && (settling || progress > 0)) render(0, false);
      else if (progress > 0) render(0, true);
      window.clearTimeout(settleTimer);
      return;
    }
    if (delta === 0) return;

    const target = delta > 0 ? 1 : 0;
    if (progress === target) return;

    const distance = delta > 0 ? Math.min(delta, depth - EXPAND_NEAR_TOP) : delta;
    const height = Math.max(1, nav.offsetHeight);
    // A reversal during a transition picks up at the position on screen.
    const transform = settling ? window.getComputedStyle(nav).transform : 'none';
    const current = transform === 'none'
      ? progress
      : clampProgress(-new DOMMatrixReadOnly(transform).m42 / height);
    const next = clampProgress(current + distance / height);
    const crossedMidpoint = target === 1 ? next >= 0.5 : next <= 0.5;

    if (crossedMidpoint) {
      window.clearTimeout(settleTimer);
      render(target, true);
    } else {
      render(next, false);
      scheduleSettle();
    }
  }

  function reset() {
    window.clearTimeout(settleTimer);
    progress = 0;
    settling = false;
    touching = false;
    sticky.style.removeProperty('--header-brands-progress');
    sticky.removeAttribute('data-brands-settling');
    sticky.removeAttribute('data-brands-hidden');
  }

  return { update, reset, settle, onTouchStart, onTouchEnd };
}

export default function useMobileHeaderSearch({ enabled, startRef, stickyRef, gridRef, slotRef }) {
  useLayoutEffect(() => {
    if (!enabled) return;

    const start = startRef.current;
    const sticky = stickyRef.current;
    const grid = gridRef.current;
    const surface = grid.parentElement;
    const slot = slotRef.current;
    const compactLabel = grid.querySelector('.s2__mobile-compact-label');
    const media = window.matchMedia(MOBILE_HEADER);
    const scrollRoot = document.scrollingElement || document.documentElement;
    const brands = trackBrandNavigation(sticky, surface.querySelector('.navbar'));
    let frame = null;
    let previousY = null;
    let travel = 0;
    let labelWidth = 0;

    const scrollIsLocked = () => document.body.style.position === 'fixed'
      || document.documentElement.classList.contains('mobile-search-open');
    let locked = scrollIsLocked();

    function measureSlot() {
      if (!media.matches) return;
      const gridBounds = grid.getBoundingClientRect();
      const slotBounds = slot.getBoundingClientRect();
      labelWidth = compactLabel.getBoundingClientRect().width || labelWidth;
      grid.style.setProperty('--header-search-compact-x', `${slotBounds.left - gridBounds.left}px`);
      grid.style.setProperty('--header-search-compact-y', `${slotBounds.top - gridBounds.top}px`);
      grid.style.setProperty('--header-search-compact-width', `${slotBounds.width}px`);
      const fitsLabel = labelWidth > 0 && slotBounds.width >= labelWidth + COMPACT_LABEL_INSETS;
      sticky.toggleAttribute('data-search-compact-label', fitsLabel);
    }

    function updateScroll() {
      frame = null;
      if (!media.matches || locked || scrollIsLocked()) return;

      // Safari can report scroll positions outside the page during a bounce.
      const maxY = Math.max(0, scrollRoot.scrollHeight - scrollRoot.clientHeight);
      const y = Math.max(0, Math.min(window.scrollY, maxY));
      const depth = Math.max(0, Math.min(y, -start.getBoundingClientRect().top));
      const delta = previousY === null ? 0 : y - previousY;
      previousY = y;
      brands.update(depth, delta);

      const nearTop = depth <= EXPAND_NEAR_TOP;
      // If a fast return to the top exposes the spacer, restore the row immediately.
      const spacerVisible = nearTop && depth < sticky.offsetHeight - surface.offsetHeight;
      sticky.toggleAttribute('data-search-instant', spacerVisible);
      if (nearTop) {
        sticky.removeAttribute('data-search-collapsed');
        travel = 0;
        return;
      }

      if (delta === 0) return;
      travel = Math.sign(travel) === Math.sign(delta) ? travel + delta : delta;
      const collapsed = sticky.hasAttribute('data-search-collapsed');
      if (!collapsed && depth >= COLLAPSE_AFTER && travel >= SCROLL_DOWN) {
        sticky.setAttribute('data-search-collapsed', '');
        travel = 0;
      } else if (collapsed && travel <= -SCROLL_UP) {
        sticky.removeAttribute('data-search-collapsed');
        travel = 0;
      }
    }

    function onScroll() {
      if (media.matches && frame === null) frame = window.requestAnimationFrame(updateScroll);
    }

    function resetScroll() {
      previousY = null;
      travel = 0;
      onScroll();
    }

    function onLayoutChange() {
      if (!media.matches) return;
      sticky.setAttribute('data-search-instant', '');
      measureSlot();
      resetScroll();
    }

    function onBreakpoint() {
      sticky.removeAttribute('data-search-collapsed');
      brands.reset();
      onLayoutChange();
    }

    const lockObserver = new MutationObserver(() => {
      const nextLocked = scrollIsLocked();
      if (locked === nextLocked) return;
      locked = nextLocked;
      if (locked) brands.settle();
      resetScroll();
    });
    lockObserver.observe(document.body, { attributes: true, attributeFilter: ['style'] });
    lockObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    const sizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(onLayoutChange) : null;
    sizeObserver?.observe(start);
    sizeObserver?.observe(slot);
    sizeObserver?.observe(compactLabel);
    measureSlot();
    updateScroll();

    if (media.addEventListener) media.addEventListener('change', onBreakpoint);
    else media.addListener(onBreakpoint);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('touchstart', brands.onTouchStart, { passive: true });
    window.addEventListener('touchend', brands.onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', brands.onTouchEnd, { passive: true });
    window.addEventListener('pageshow', resetScroll);
    window.addEventListener('popstate', resetScroll);
    if (!sizeObserver) window.addEventListener('resize', onLayoutChange);

    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      lockObserver.disconnect();
      sizeObserver?.disconnect();
      if (media.removeEventListener) media.removeEventListener('change', onBreakpoint);
      else media.removeListener(onBreakpoint);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('touchstart', brands.onTouchStart);
      window.removeEventListener('touchend', brands.onTouchEnd);
      window.removeEventListener('touchcancel', brands.onTouchEnd);
      window.removeEventListener('pageshow', resetScroll);
      window.removeEventListener('popstate', resetScroll);
      window.removeEventListener('resize', onLayoutChange);
      sticky.removeAttribute('data-search-collapsed');
      sticky.removeAttribute('data-search-compact-label');
      sticky.removeAttribute('data-search-instant');
      brands.reset();
    };
  }, [enabled, startRef, stickyRef, gridRef, slotRef]);
}
