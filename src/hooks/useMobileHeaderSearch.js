import { useLayoutEffect } from 'react';

const MOBILE_HEADER = '(max-width: 768px)';
const TOP_DEPTH = 24;
const SCROLL_DISTANCE = 192;
const SETTLE_DELAY = 140;
const REVERSE_DISTANCE = 4;
const COMPACT_LABEL_INSETS = 40;
const NAV_FADE_END = 2 / 3;
const clampProgress = value => Math.max(0, Math.min(1, value));

export default function useMobileHeaderSearch({ enabled, startRef, stickyRef, gridRef, slotRef }) {
  useLayoutEffect(() => {
    if (!enabled) return;

    const start = startRef.current;
    const sticky = stickyRef.current;
    const grid = gridRef.current;
    const slot = slotRef.current;
    const searchRow = grid.querySelector('.header__search');
    const nav = sticky.querySelector('.navbar');
    const compactLabel = grid.querySelector('.s2__mobile-compact-label');
    const media = window.matchMedia(MOBILE_HEADER);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const scrollRoot = document.scrollingElement || document.documentElement;
    const scrollIsLocked = () => document.body.style.position === 'fixed'
      || document.documentElement.classList.contains('mobile-search-open');

    let locked = scrollIsLocked();
    let maxY = 0;
    let startY = 0;
    let collapsibleHeight = 1;
    let previousY = null;
    let maxProgress = 1;
    let goal = 0;
    let position = 0;
    let velocity = 0;
    let rendered = 0;
    let snapping = false;
    let reversal = 0;
    let touching = false;
    let settleTimer;
    let frame = null;
    let lastTime = null;
    let scrollPending = false;
    let labelWidth = 0;

    const scrollY = () => Math.max(0, Math.min(window.scrollY, maxY));

    function requestFrame() {
      if (media.matches && !locked && frame === null) frame = window.requestAnimationFrame(update);
    }

    function onScroll() {
      scrollPending = true;
      requestFrame();
    }

    function measurePage() {
      if (!media.matches || locked) return;
      maxY = Math.max(0, scrollRoot.scrollHeight - scrollRoot.clientHeight);
      startY = start.getBoundingClientRect().top + window.scrollY;
      onScroll();
    }

    function measureHeader() {
      if (!media.matches || locked) return;
      const bounds = grid.getBoundingClientRect();
      const compact = slot.getBoundingClientRect();
      if (!bounds.width || !compact.width) return;
      const widthLoss = Math.max(0, bounds.width - compact.width);
      collapsibleHeight = Math.max(1, nav.offsetHeight + searchRow.offsetHeight);
      labelWidth = compactLabel.offsetWidth || labelWidth;
      grid.style.setProperty('--header-search-compact-x', `${compact.left - bounds.left}px`);
      grid.style.setProperty('--header-search-compact-y', `${compact.top - bounds.top}px`);
      grid.style.setProperty('--header-search-compact-width', `${compact.width}px`);
      grid.style.setProperty('--header-search-width-loss', `${widthLoss}px`);
      grid.style.setProperty('--header-search-shrink', widthLoss / Math.max(1, bounds.width));
      sticky.toggleAttribute('data-search-compact-label', labelWidth > 0
        && compact.width >= labelWidth + COMPACT_LABEL_INSETS);
      onScroll();
    }

    function paint() {
      const visible = reducedMotion.matches ? Number(maxProgress === 1 && position >= .5) : position;
      if (visible === rendered) return;
      sticky.style.setProperty('--header-collapse', visible);
      if ((visible >= NAV_FADE_END) !== (rendered >= NAV_FADE_END)) {
        sticky.toggleAttribute('data-header-nav-hidden', visible >= NAV_FADE_END);
      }
      rendered = visible;
    }

    function snap(target) {
      window.clearTimeout(settleTimer);
      goal = target;
      snapping = true;
      reversal = 0;
      if (position !== goal) requestFrame();
    }

    function settleWhenIdle() {
      window.clearTimeout(settleTimer);
      if (!touching && !locked && !snapping && goal > 0 && goal < 1) {
        settleTimer = window.setTimeout(() => snap(goal >= .5 && maxProgress === 1 ? 1 : 0), SETTLE_DELAY);
      }
    }

    function readScroll() {
      const y = scrollY();
      const depth = Math.max(0, y - startY);
      const travelFrom = previousY ?? y;
      let delta = Math.max(0, depth - TOP_DEPTH) - Math.max(0, travelFrom - startY - TOP_DEPTH);
      previousY = y;
      maxProgress = clampProgress(depth / collapsibleHeight);
      if (depth <= TOP_DEPTH) {
        goal = 0;
        snapping = true;
        reversal = 0;
        window.clearTimeout(settleTimer);
        return;
      }
      if (!delta) return;
      const target = delta > 0 ? 1 : 0;
      if (snapping) {
        if (goal === target) {
          reversal = 0;
          return;
        }
        reversal += delta;
        if (Math.abs(reversal) < REVERSE_DISTANCE) return;
        delta = reversal;
        reversal = 0;
        goal = position;
        snapping = false;
      }
      const next = Math.min(maxProgress, clampProgress(goal + delta / SCROLL_DISTANCE));
      if (target === 1 ? next >= .5 && maxProgress === 1 : next <= .5) snap(target);
      else {
        goal = next;
        settleWhenIdle();
      }
    }

    function update(now) {
      frame = null;
      if (!media.matches || locked) return;
      if (scrollPending) {
        scrollPending = false;
        readScroll();
      }
      const target = Math.min(goal, maxProgress);
      // Follow coalesced scroll samples continuously. A late frame must not finish the gesture in one jump.
      const dt = Math.min(0.025, (now - (lastTime ?? now - 1000 / 60)) / 1000);
      const rate = snapping ? 17 : 36;
      const error = position - target;
      if (velocity * error > 0) velocity = 0;
      const spring = velocity + rate * error;
      const decay = Math.exp(-rate * dt);
      const next = target + (error + spring * dt) * decay;
      velocity = (velocity - rate * spring * dt) * decay;
      position = Math.min(maxProgress, clampProgress(next));
      if (reducedMotion.matches || (Math.abs(position - target) < .0008 && Math.abs(velocity) < .015)) {
        position = target;
        velocity = 0;
        lastTime = null;
        snapping = false;
        paint();
        return;
      }
      paint();
      lastTime = now;
      requestFrame();
    }

    function stop() {
      window.clearTimeout(settleTimer);
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      lastTime = null;
      scrollPending = false;
      velocity = 0;
      reversal = 0;
      snapping = false;
    }

    function rebaseScroll() {
      measurePage();
      previousY = scrollY();
      measureHeader();
    }

    function onBreakpoint() {
      stop();
      goal = position = 0;
      touching = false;
      maxProgress = 1;
      paint();
      rebaseScroll();
    }

    function onTouchStart() {
      touching = true;
      window.clearTimeout(settleTimer);
    }

    function onTouchEnd(event) {
      touching = event.touches.length > 0;
      settleWhenIdle();
    }

    const lockObserver = new MutationObserver(() => {
      const nextLocked = scrollIsLocked();
      if (locked === nextLocked) return;
      locked = nextLocked;
      if (locked) {
        stop();
        touching = false;
        goal = position;
      } else {
        rebaseScroll();
        settleWhenIdle();
      }
    });
    lockObserver.observe(document.body, { attributes: true, attributeFilter: ['style'] });
    lockObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    const headerSize = typeof ResizeObserver === 'function' ? new ResizeObserver(measureHeader) : null;
    for (const element of [grid, slot, compactLabel, nav]) headerSize?.observe(element);
    const pageSize = typeof ResizeObserver === 'function' ? new ResizeObserver(measurePage) : null;
    pageSize?.observe(sticky.parentElement);
    pageSize?.observe(scrollRoot);
    rebaseScroll();

    if (media.addEventListener) media.addEventListener('change', onBreakpoint);
    else media.addListener(onBreakpoint);
    reducedMotion.addEventListener?.('change', requestFrame);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('pageshow', rebaseScroll);
    window.addEventListener('popstate', rebaseScroll);
    window.addEventListener('resize', measurePage);
    if (!headerSize) window.addEventListener('resize', measureHeader);

    return () => {
      stop();
      lockObserver.disconnect();
      headerSize?.disconnect();
      pageSize?.disconnect();
      if (media.removeEventListener) media.removeEventListener('change', onBreakpoint);
      else media.removeListener(onBreakpoint);
      reducedMotion.removeEventListener?.('change', requestFrame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('pageshow', rebaseScroll);
      window.removeEventListener('popstate', rebaseScroll);
      window.removeEventListener('resize', measurePage);
      window.removeEventListener('resize', measureHeader);
      sticky.style.removeProperty('--header-collapse');
      sticky.removeAttribute('data-header-nav-hidden');
      sticky.removeAttribute('data-search-compact-label');
    };
  }, [enabled, startRef, stickyRef, gridRef, slotRef]);
}
