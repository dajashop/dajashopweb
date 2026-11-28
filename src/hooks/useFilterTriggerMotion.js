import { useEffect, useLayoutEffect, useRef } from 'react';

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const clamp = value => Math.max(0, Math.min(1, value));
const IDLE_MS = 140;
const REVERSE_PX = 4;

function progress() {
  return { value: 0, goal: 0, velocity: 0, snapped: true, reversal: 0 };
}

function snap(track, goal) {
  track.goal = goal;
  track.snapped = true;
  track.reversal = 0;
}

// Inputs are the two scroll positions projected onto the same measured range.
// A Safari toolbar resize alone therefore never counts as a swipe.
function follow(track, y, previousY, start, distance, restore) {
  const sample = clamp((y - start) / distance);
  let delta = sample - clamp((previousY - start) / distance);
  if (restore) {
    snap(track, Number(sample >= 0.5));
    track.value = track.goal;
    track.velocity = 0;
    return;
  }
  if (sample === 0 || sample === 1) {
    snap(track, sample);
    return;
  }
  if (!delta) return;

  if (track.snapped) {
    if (Math.sign(delta) === (track.goal === 1 ? 1 : -1)) {
      track.reversal = 0;
      return;
    }
    track.reversal += delta;
    if (Math.abs(track.reversal) * distance < REVERSE_PX) return;
    delta = track.reversal;
    track.reversal = 0;
    track.snapped = false;
    track.goal = track.value;
  }
  const previous = track.goal;
  track.goal = clamp(previous + delta);
  if (previous < 0.5 && track.goal >= 0.5) snap(track, 1);
  else if (previous > 0.5 && track.goal <= 0.5) snap(track, 0);
}

function advance(track, seconds, settleRate) {
  if (track.value === track.goal && track.velocity === 0) return false;
  const rate = track.snapped ? settleRate : 46;
  const offset = track.value - track.goal;
  const spring = track.velocity + rate * offset;
  const decay = Math.exp(-rate * seconds);
  track.value = clamp(track.goal + (offset + spring * seconds) * decay);
  track.velocity = (track.velocity - rate * spring * seconds) * decay;
  if (Math.abs(track.value - track.goal) < 0.0004 && Math.abs(track.velocity) < 0.008) {
    track.value = track.goal;
    track.velocity = 0;
    return false;
  }
  return true;
}

export default function useFilterTriggerMotion({ endSlot, endMarker, topRef, floatingRef, fixedAnchorRef, scrollKey }) {
  const restoreEntry = useRef(null);
  useBrowserLayoutEffect(() => {
    if (!endSlot) return;
    const top = topRef.current;
    const button = floatingRef.current;
    const content = button.firstElementChild;
    const marker = endMarker.current;
    const main = endSlot.parentElement;
    const pin = fixedAnchorRef.current;
    const header = document.querySelector('[data-site-header]');
    const mobile = window.matchMedia('(max-width: 1023px)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const viewport = window.visualViewport;
    const departure = progress();
    const landing = progress();
    let layout, previousY, lastFrame, paintedX, paintedY, paintedInset;
    let frame = null;
    let idleTimer;
    let pinY = 0;
    let width = window.innerWidth;
    let dirty = true;
    let pinDirty = true;
    let restoring = true;
    let touching = false;
    let floating = false;
    let locked = document.body.style.position === 'fixed';
    let nativeFrom = 0;
    let nativeTo = 0;

    function measure() {
      const start = top.getBoundingClientRect();
      const end = marker.getBoundingClientRect();
      if (!start.width || !end.width) return null;
      const y = window.scrollY;
      const style = window.getComputedStyle(button);
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      return {
        top: start.top + y, startRight: start.right, startWidth: start.width,
        end: end.bottom + y, right: end.right, width: end.width,
        main: main.getBoundingClientRect().top + y, header: (header?.offsetHeight ?? 0) + 8,
        compact: Math.min(end.width, content.offsetWidth + padding + button.offsetWidth - button.clientWidth),
      };
    }

    function setFloating(active) {
      if (active === floating) return;
      const transferFocus = document.activeElement === (active ? top : button);
      endSlot.toggleAttribute('data-floating', active);
      top.toggleAttribute('inert', active);
      floating = active;
      if (!active) {
        endSlot.style.removeProperty('transform');
        button.style.removeProperty('transform');
        content.style.removeProperty('transform');
        paintedX = paintedY = paintedInset = undefined;
      }
      if (transferFocus) (active ? button : top).focus({ preventScroll: true });
    }

    function queue() {
      if (frame === null && mobile.matches && !locked) frame = window.requestAnimationFrame(update);
    }
    function onScroll() {
      if (!mobile.matches || locked) return;
      const y = window.scrollY;
      if (!dirty && !pinDirty && !restoring && frame === null && y > nativeFrom && y < nativeTo) {
        previousY = y;
        return;
      }
      queue();
    }
    function settleWhenIdle() {
      window.clearTimeout(idleTimer);
      if (touching || locked || (departure.snapped && landing.snapped)) return;
      idleTimer = window.setTimeout(() => {
        if (!departure.snapped) snap(departure, Number(departure.goal >= 0.5));
        if (!landing.snapped) snap(landing, Number(landing.goal >= 0.5));
        queue();
      }, IDLE_MS);
    }

    function update(now) {
      frame = null;
      if (!mobile.matches || locked || button.getAttribute('aria-expanded') === 'true') return;
      const measured = dirty;
      if (dirty) {
        layout = measure();
        dirty = false;
      }
      if (!layout) return;
      if (pinDirty) {
        pinY = pin.getBoundingClientRect().top;
        pinDirty = false;
      }
      const y = Math.max(0, window.scrollY);
      const from = previousY ?? y;
      previousY = y;
      const available = Math.max(1, pinY - layout.header);
      const topEnd = Math.max(1, layout.top - layout.header);
      const topSpan = Math.max(1, Math.min(280, available * 0.40, topEnd));
      const bottomStart = layout.end - pinY;
      const bottomSpan = Math.max(1, Math.min(260, available * 0.40));
      const shortList = bottomStart <= topEnd;
      const skippedListing = (from < topEnd && y >= bottomStart) || (from >= bottomStart && y < topEnd);
      const instant = restoring || reduced.matches || shortList
        || ((measured || skippedListing) && Math.abs(y - from) > window.innerHeight);
      restoring = false;

      follow(departure, y, from, topEnd - topSpan, topSpan, instant);
      follow(landing, y, from, bottomStart, bottomSpan, instant);
      if (y !== from) settleWhenIdle();
      const seconds = Math.max(0, Math.min(0.034, (now - (lastFrame ?? now - 1000 / 120)) / 1000));
      const leaving = advance(departure, seconds, 19);
      const docking = advance(landing, seconds, 16);
      lastFrame = leaving || docking ? now : undefined;
      if (leaving || docking) queue();
      // Let the browser scroll the settled inline or sticky control without a JS frame.
      nativeFrom = nativeTo = y;
      if (!leaving && !docking) {
        if (shortList || y <= topEnd - topSpan) {
          nativeFrom = -Infinity;
          nativeTo = shortList ? Infinity : topEnd - topSpan;
        } else if (y >= bottomStart + bottomSpan) {
          nativeFrom = bottomStart + bottomSpan;
          nativeTo = Infinity;
        } else if (y >= topEnd && y <= bottomStart) {
          nativeFrom = topEnd;
          nativeTo = bottomStart;
        }
      }

      // A short page can show both ordinary buttons. On a long page, the bottom
      // button doubles as the sticky trigger and keeps its real place after pagination.
      setFloating(!shortList && departure.value > 0);
      if (!floating) return;
      const stickyY = Math.max(layout.main - y, Math.min(pinY, layout.end - y));
      const startY = Math.max(layout.header, layout.top - y);
      const topWeight = 1 - departure.value;
      const compactWidth = layout.compact + (layout.width - layout.compact) * landing.value;
      const visibleWidth = compactWidth + (layout.startWidth - compactWidth) * topWeight;
      const inset = Math.max(0, layout.width - visibleWidth);
      const x = (layout.startRight - layout.right) * topWeight;
      const dy = Math.min(0, startY - stickyY) * topWeight;
      if (x !== paintedX || dy !== paintedY) {
        endSlot.style.transform = x || dy ? `translate3d(${x}px, ${dy}px, 0)` : '';
        paintedX = x;
        paintedY = dy;
      }
      if (inset !== paintedInset) {
        // Slide the full-size surface in its clip and keep its contents centered
        // within the visible hit area. Corners, type and icon never change scale.
        button.style.transform = inset ? `translate3d(${inset}px, 0, 0)` : '';
        content.style.transform = inset ? `translate3d(${-inset / 2}px, 0, 0)` : '';
        paintedInset = inset;
      }
    }

    function invalidate() {
      dirty = pinDirty = true;
      queue();
    }
    function moveViewport() {
      pinDirty = true;
      queue();
    }
    function resize() {
      if (window.innerWidth === width) return moveViewport();
      width = window.innerWidth;
      invalidate();
    }
    function restore() {
      window.clearTimeout(idleTimer);
      restoring = true;
      lastFrame = undefined;
      if (!mobile.matches) setFloating(false);
      invalidate();
    }
    function touchStart() {
      touching = true;
      window.clearTimeout(idleTimer);
    }
    function touchEnd(event) {
      touching = event.touches.length > 0;
      settleWhenIdle();
    }

    const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(invalidate) : null;
    for (const node of [top.parentElement.parentElement, content, endSlot, main, header, document.body]) {
      if (node) sizes?.observe(node);
    }
    const listChanges = sizes ? null : new MutationObserver(invalidate);
    if (listChanges) {
      listChanges.observe(main, { childList: true, subtree: true, characterData: true });
      main.addEventListener('load', invalidate, true);
    }
    const lock = new MutationObserver(() => {
      const next = document.body.style.position === 'fixed';
      if (next === locked) return;
      locked = next;
      touching = false;
      restore();
    });
    lock.observe(document.body, { attributes: true, attributeFilter: ['style'] });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('touchstart', touchStart, { passive: true });
    window.addEventListener('touchend', touchEnd, { passive: true });
    window.addEventListener('touchcancel', touchEnd, { passive: true });
    window.addEventListener('resize', resize);
    window.addEventListener('pageshow', restore);
    viewport?.addEventListener('resize', moveViewport);
    viewport?.addEventListener('scroll', moveViewport);
    for (const media of [mobile, reduced]) {
      if (media.addEventListener) media.addEventListener('change', restore);
      else media.addListener(restore);
    }
    restoreEntry.current = restore;
    update(performance.now());
    restore(); // The parent restores catalog history in its layout effect.
    return () => {
      restoreEntry.current = null;
      window.clearTimeout(idleTimer);
      if (frame !== null) window.cancelAnimationFrame(frame);
      sizes?.disconnect();
      listChanges?.disconnect();
      if (listChanges) main.removeEventListener('load', invalidate, true);
      lock.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('touchstart', touchStart);
      window.removeEventListener('touchend', touchEnd);
      window.removeEventListener('touchcancel', touchEnd);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pageshow', restore);
      viewport?.removeEventListener('resize', moveViewport);
      viewport?.removeEventListener('scroll', moveViewport);
      for (const media of [mobile, reduced]) {
        if (media.removeEventListener) media.removeEventListener('change', restore);
        else media.removeListener(restore);
      }
      endSlot.removeAttribute('data-floating');
      endSlot.style.removeProperty('transform');
      top.removeAttribute('inert');
      button.style.removeProperty('transform');
      content.style.removeProperty('transform');
    };
  }, [endSlot, endMarker, topRef, floatingRef, fixedAnchorRef]);
  useBrowserLayoutEffect(() => { restoreEntry.current?.(); }, [scrollKey]);
}
