import { useLayoutEffect } from 'react';

const MOBILE_HEADER = '(max-width: 768px)';
const TOP_DEPTH = 24;
const SCROLL_DISTANCE = 176;
const SETTLE_DELAY = 140;
const SETTLE_DURATION = 300;
const REVERSE_DISTANCE = 4;
const COMPACT_LABEL_INSETS = 40; // Icon space and trailing padding.

const clampProgress = (value) => Math.max(0, Math.min(1, value));

export default function useMobileHeaderSearch({ enabled, startRef, stickyRef, gridRef, slotRef }) {
  useLayoutEffect(() => {
    if (!enabled) return;

    const start = startRef.current;
    const sticky = stickyRef.current;
    const grid = gridRef.current;
    const surface = grid.parentElement;
    const slot = slotRef.current;
    const searchRow = grid.querySelector('.header__search');
    const nav = surface.querySelector('.navbar');
    const compactLabel = grid.querySelector('.s2__mobile-compact-label');
    const media = window.matchMedia(MOBILE_HEADER);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const scrollRoot = document.scrollingElement || document.documentElement;
    const scrollIsLocked = () => document.body.style.position === 'fixed'
      || document.documentElement.classList.contains('mobile-search-open');

    let locked = scrollIsLocked();
    let frame = null;
    let scrollPending = false;
    let previousDepth = null;
    let progress = 0;
    let renderedProgress = 0;
    let maxProgress = 1;
    let motion = null;
    let reversal = 0;
    let touching = false;
    let settleTimer;
    let labelWidth = 0;

    function measureSlot() {
      if (!media.matches) return;
      const gridBounds = grid.getBoundingClientRect();
      const slotBounds = slot.getBoundingClientRect();
      labelWidth = compactLabel.getBoundingClientRect().width || labelWidth;
      grid.style.setProperty('--header-search-compact-x', `${slotBounds.left - gridBounds.left}px`);
      grid.style.setProperty('--header-search-compact-y', `${slotBounds.top - gridBounds.top}px`);
      grid.style.setProperty('--header-search-compact-width', `${slotBounds.width}px`);
      sticky.toggleAttribute('data-search-compact-label', labelWidth > 0
        && slotBounds.width >= labelWidth + COMPACT_LABEL_INSETS);
    }

    function paint(next) {
      progress = Math.min(maxProgress, clampProgress(next));
      const visible = reducedMotion.matches ? Number(maxProgress === 1 && progress >= 0.5) : progress;
      if (visible === renderedProgress) return;
      renderedProgress = visible;
      sticky.style.setProperty('--header-collapse', visible);
      sticky.toggleAttribute('data-header-collapsed', visible === 1);
    }

    function queueFrame() {
      if (frame === null) frame = window.requestAnimationFrame(update);
    }

    function animateTo(target) {
      window.clearTimeout(settleTimer);
      reversal = 0;
      if (reducedMotion.matches || progress === target) {
        motion = null;
        paint(target);
        return;
      }
      motion = { from: progress, target, start: null };
      queueFrame();
    }

    function scheduleSettle() {
      window.clearTimeout(settleTimer);
      if (!locked && !touching && !motion && progress > 0 && progress < 1) {
        settleTimer = window.setTimeout(() => {
          animateTo(progress >= 0.5 && maxProgress === 1 ? 1 : 0);
        }, SETTLE_DELAY);
      }
    }

    function readScroll() {
      // Ignore Safari's bounce beyond the document's scroll range.
      const maxY = Math.max(0, scrollRoot.scrollHeight - scrollRoot.clientHeight);
      const y = Math.max(0, Math.min(window.scrollY, maxY));
      const depth = Math.max(0, Math.min(y, -start.getBoundingClientRect().top));
      const travel = Math.max(0, depth - TOP_DEPTH);
      let delta = previousDepth === null ? 0 : travel - Math.max(0, previousDepth - TOP_DEPTH);
      previousDepth = depth;

      // Near the top, keep the animated header covering its reserved space.
      const collapsibleHeight = nav.offsetHeight + searchRow.offsetHeight
        + sticky.offsetHeight - surface.offsetHeight;
      maxProgress = clampProgress(depth / Math.max(1, collapsibleHeight));
      if (depth <= TOP_DEPTH) {
        paint(progress);
        if (motion?.target !== 0) animateTo(0);
        return;
      }
      if (!delta) {
        paint(progress);
        return;
      }

      const target = delta > 0 ? 1 : 0;
      if (motion) {
        if (motion.target === target) {
          reversal = 0;
          return;
        }
        reversal += delta;
        if (Math.abs(reversal) < REVERSE_DISTANCE) return;
        delta = reversal;
        motion = null;
      }
      reversal = 0;

      const next = Math.min(maxProgress, clampProgress(progress + delta / SCROLL_DISTANCE));
      const crossed = target === 1 ? next >= 0.5 && maxProgress === 1 : next <= 0.5;
      if (crossed) animateTo(target);
      else {
        paint(next);
        scheduleSettle();
      }
    }

    function update(now) {
      frame = null;
      if (!media.matches || locked || scrollIsLocked()) return;
      if (scrollPending) {
        scrollPending = false;
        readScroll();
      }
      if (!motion) return;
      motion.start ??= now;
      const time = clampProgress((now - motion.start) / SETTLE_DURATION);
      const eased = 1 - (1 - time) ** 3;
      if (time === 1) {
        paint(motion.target);
        motion = null;
        scheduleSettle();
      } else {
        paint(motion.from + (motion.target - motion.from) * eased);
        queueFrame();
      }
    }

    function onScroll() {
      if (!media.matches || locked) return;
      scrollPending = true;
      queueFrame();
    }

    function resetScroll() {
      previousDepth = null;
      onScroll();
    }

    function onTouchStart() {
      touching = true;
      window.clearTimeout(settleTimer);
    }

    function onTouchEnd(event) {
      touching = event.touches.length > 0;
      scheduleSettle();
    }

    function onLayoutChange() {
      measureSlot();
      resetScroll();
    }

    function stopMotion() {
      window.clearTimeout(settleTimer);
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      scrollPending = false;
      motion = null;
      reversal = 0;
    }

    function onBreakpoint() {
      stopMotion();
      maxProgress = 1;
      touching = false;
      paint(0);
      onLayoutChange();
    }

    function onMotionPreference() {
      if (reducedMotion.matches && motion) animateTo(motion.target);
      else paint(progress);
    }

    const lockObserver = new MutationObserver(() => {
      const nextLocked = scrollIsLocked();
      if (locked === nextLocked) return;
      locked = nextLocked;
      if (locked) {
        touching = false;
        stopMotion();
      } else {
        resetScroll();
        scheduleSettle();
      }
    });
    lockObserver.observe(document.body, { attributes: true, attributeFilter: ['style'] });
    lockObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    const sizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(onLayoutChange) : null;
    sizeObserver?.observe(start);
    sizeObserver?.observe(slot);
    sizeObserver?.observe(compactLabel);
    sizeObserver?.observe(nav);
    onLayoutChange();

    if (media.addEventListener) media.addEventListener('change', onBreakpoint);
    else media.addListener(onBreakpoint);
    reducedMotion.addEventListener?.('change', onMotionPreference);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('pageshow', resetScroll);
    window.addEventListener('popstate', resetScroll);
    if (!sizeObserver) window.addEventListener('resize', onLayoutChange);

    return () => {
      stopMotion();
      lockObserver.disconnect();
      sizeObserver?.disconnect();
      if (media.removeEventListener) media.removeEventListener('change', onBreakpoint);
      else media.removeListener(onBreakpoint);
      reducedMotion.removeEventListener?.('change', onMotionPreference);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('pageshow', resetScroll);
      window.removeEventListener('popstate', resetScroll);
      window.removeEventListener('resize', onLayoutChange);
      sticky.style.removeProperty('--header-collapse');
      sticky.removeAttribute('data-header-collapsed');
      sticky.removeAttribute('data-search-compact-label');
    };
  }, [enabled, startRef, stickyRef, gridRef, slotRef]);
}
