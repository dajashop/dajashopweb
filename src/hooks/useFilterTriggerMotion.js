import { useEffect, useLayoutEffect, useRef } from 'react';

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const clamp = value => Math.max(0, Math.min(1, value));
const SCROLL_SLOP = 5;
const FOLLOW_SECONDS = 0.024;

// A continuous dead band: slow movement accumulates, but a few pixels either
// side of a held position do not repeatedly reverse the animation.
function gestureScroll(raw, previous) {
  return Math.max(raw - SCROLL_SLOP, Math.min(raw + SCROLL_SLOP, previous));
}

function progress() {
  return { value: 0, goal: 0, velocity: 0, snapped: true, direction: 0, followTime: 0 };
}

function snap(track, goal) {
  track.goal = goal;
  track.snapped = true;
  track.direction = 0;
}

// Inputs are the two scroll positions projected onto the same measured range.
// A Safari toolbar resize alone therefore never counts as a swipe.
function follow(track, y, previousY, start, distance, restore, anchorMoved) {
  const sample = clamp((y - start) / distance);
  const delta = sample - clamp((previousY - start) / distance);
  if (restore) {
    snap(track, Number(sample >= 0.5));
    track.value = track.goal;
    track.velocity = 0;
    return;
  }
  if ((y !== previousY || anchorMoved) && (sample === 0 || sample === 1)) {
    snap(track, sample);
    return;
  }
  if (!delta) return;

  const direction = Math.sign(delta);
  if (track.snapped && direction === (track.goal === 1 ? 1 : -1)) return;
  if (track.snapped || direction !== track.direction) {
    track.snapped = false;
    track.goal = track.value;
    track.velocity = 0;
  }
  track.direction = direction;
  track.followTime = FOLLOW_SECONDS;
  const previous = track.goal;
  track.goal = clamp(previous + delta);
  if (previous < 0.5 && track.goal >= 0.5) snap(track, 1);
  else if (previous > 0.5 && track.goal <= 0.5) snap(track, 0);
}

function advance(track, seconds, settleRate) {
  if (track.value === track.goal && track.velocity === 0) return false;
  if (!seconds) return true;
  if (!track.snapped) {
    // Interpolate between display frames, then stop exactly at the last accepted sample.
    const before = track.value;
    track.value = seconds >= track.followTime ? track.goal
      : before + (track.goal - before) * seconds / track.followTime;
    track.followTime = Math.max(0, track.followTime - seconds);
    track.velocity = (track.value - before) / seconds;
    if (track.value !== track.goal) return true;
    track.velocity = 0;
    return false;
  }
  const rate = settleRate;
  const offset = track.value - track.goal;
  // Only carry velocity that can reach the destination without crossing it.
  const direction = Math.sign(-offset);
  track.velocity = direction * Math.max(0, Math.min(
    direction * track.velocity, rate * Math.abs(offset),
  ));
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
    let layout, previousY, acceptedY, lastFrame, paintedX, paintedY, paintedInset;
    let screenY;
    let joinedTop = false;
    let frame = null;
    let pinY = 0;
    let width = window.innerWidth;
    let dirty = true;
    let pinDirty = true;
    let restoring = true;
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
        screenY = undefined;
        joinedTop = false;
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
        acceptedY = gestureScroll(y, acceptedY ?? y);
        return;
      }
      queue();
    }
    function update(now) {
      frame = null;
      if (!mobile.matches || locked || button.getAttribute('aria-expanded') === 'true') return;
      const measured = dirty;
      const previousLayout = layout;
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

      const previousInput = acceptedY ?? y;
      acceptedY = instant || y === 0 ? y : gestureScroll(y, previousInput);
      const topStart = topEnd - topSpan;
      const topMoved = measured && previousLayout && Math.abs(layout.top - previousLayout.top) > SCROLL_SLOP;
      const endMoved = measured && previousLayout && Math.abs(layout.end - previousLayout.end) > SCROLL_SLOP;
      follow(departure, acceptedY, previousInput, topStart, topSpan, instant, topMoved);
      follow(landing, acceptedY, previousInput, bottomStart, bottomSpan, instant, endMoved);
      const seconds = Math.max(0, Math.min(0.034, (now - (lastFrame ?? now - 1000 / 120)) / 1000));
      const previousDeparture = departure.value;
      const leaving = advance(departure, seconds, 19);
      const docking = advance(landing, seconds, 16);
      lastFrame = leaving || docking ? now : undefined;
      if (leaving || docking) queue();
      // Let the browser scroll the settled inline or sticky control without a JS frame.
      nativeFrom = nativeTo = y;
      if (!leaving && !docking) {
        if (shortList || (y <= topStart && departure.value === 0)) {
          nativeFrom = -Infinity;
          nativeTo = shortList ? Infinity : topStart - SCROLL_SLOP;
        } else if (y >= bottomStart + bottomSpan && landing.value === 1) {
          nativeFrom = bottomStart + bottomSpan + SCROLL_SLOP;
          nativeTo = Infinity;
        } else if (departure.value === 1 && landing.value === 0) {
          nativeFrom = topEnd + SCROLL_SLOP;
          nativeTo = bottomStart - SCROLL_SLOP;
        }
      }

      // A short page can show both ordinary buttons. On a long page, the bottom
      // button doubles as the sticky trigger and keeps its real place after pagination.
      setFloating(!shortList && departure.value > 0);
      if (!floating) return;
      const stickyY = Math.max(layout.main - y, Math.min(pinY, layout.end - y));
      const inlineY = Math.min(stickyY, layout.top - y);
      const step = departure.value - previousDeparture;
      if (departure.value === 1) {
        screenY = stickyY;
        if (landing.value > 0 && landing.value < 1) {
          const steadyY = Math.max(layout.main - acceptedY, Math.min(pinY, layout.end - acceptedY));
          // Use the filtered position through the gesture, meeting native sticky
          // positioning exactly at each end of the handoff.
          const weight = Math.min(1, 12 * Math.min(landing.value, 1 - landing.value));
          screenY += (steadyY - stickyY) * weight;
        }
        joinedTop = false;
      } else {
        // Advance from the last painted point. Recomputing the entire path from
        // the scrolling row every frame previously pulled the button backwards.
        screenY ??= Math.min(stickyY, layout.top - from);
        if (step > 0) {
          joinedTop = false;
          screenY += (stickyY - screenY) * step / (1 - previousDeparture);
        } else if (step < 0 && !joinedTop) {
          // Aim ahead of the returning row, converging on its actual position.
          // When the row meets the button it carries the remaining width change.
          const lead = Math.min(topSpan * departure.value, Math.max(0, y - topStart));
          const destination = Math.min(stickyY, inlineY + lead);
          const fraction = -step / previousDeparture;
          screenY -= Math.max(0, screenY - destination) * fraction;
          joinedTop = inlineY >= screenY;
        }
        screenY = joinedTop ? inlineY : Math.min(stickyY, screenY);
      }
      const topWeight = 1 - departure.value;
      const compactWidth = layout.compact + (layout.width - layout.compact) * landing.value;
      const visibleWidth = compactWidth + (layout.startWidth - compactWidth) * topWeight;
      const inset = Math.max(0, layout.width - visibleWidth);
      const x = (layout.startRight - layout.right) * topWeight;
      const dy = screenY - stickyY;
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
      restoring = true;
      lastFrame = undefined;
      if (!mobile.matches) setFloating(false);
      invalidate();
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
      restore();
    });
    lock.observe(document.body, { attributes: true, attributeFilter: ['style'] });
    window.addEventListener('scroll', onScroll, { passive: true });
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
      if (frame !== null) window.cancelAnimationFrame(frame);
      sizes?.disconnect();
      listChanges?.disconnect();
      if (listChanges) main.removeEventListener('load', invalidate, true);
      lock.disconnect();
      window.removeEventListener('scroll', onScroll);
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
