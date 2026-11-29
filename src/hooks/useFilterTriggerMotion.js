import { useEffect, useLayoutEffect, useRef } from 'react';
import { advanceScrollMotion } from '../utils/scrollMotion.js';

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const SLOP = 5;
const SCROLL_IDLE_MS = 140;
const clamp = n => Math.min(1, Math.max(0, n));
const translate = (x, y = 0) => (x || y) ? `translate3d(${x}px, ${y}px, 0)` : 'none';

function drag(progress, delta) {
  const next = clamp(progress + delta);
  if (delta > 0 && progress <= 0.5 && next >= 0.5) return 1;
  if (delta < 0 && progress >= 0.5 && next <= 0.5) return 0;
  return next;
}

function follow(motion, target, now, rate, instant) {
  const before = motion.position;
  if (!instant && before !== target) {
    advanceScrollMotion(motion, target, now, rate);
    const remaining = target - motion.position;
    if ((target - before) * remaining > 0 &&
        (Math.abs(remaining) >= .0005 || Math.abs(motion.velocity) >= .015)) return true;
  }
  motion.position = target;
  motion.velocity = 0;
  motion.lastTime = null;
  return false;
}

function surface(button) {
  return { clip: button.parentElement, button, label: button.firstElementChild };
}

export default function useFilterTriggerMotion({ endSlot, endMarker, topRef, floatingRef, fixedAnchorRef, scrollKey }) {
  const restoreEntry = useRef(null);
  useBrowserLayoutEffect(() => {
    if (!endSlot) return;
    const home = surface(topRef.current);
    const end = surface(floatingRef.current);
    const row = home.clip.parentElement;
    const marker = endMarker.current;
    const header = document.querySelector('[data-site-header]');
    const mobile = window.matchMedia('(max-width: 1023px)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const viewport = window.visualViewport;
    let owner = home;
    let offsetY = 0, insetX = 0;
    let layout, acceptedY, frame, pinY, launch;
    let departure = 0;
    let landing = 0;
    const travel = { position: 0, velocity: 0, lastTime: null };
    const dock = { position: 0, velocity: 0, lastTime: null };
    let touching = false;
    let releasedZone = null;
    let idleTimer;
    let dirty = true;
    let pinDirty = true;
    let inputPending = true;
    let placeImmediately = false;
    let reset = true;
    let locked = document.body.style.position === 'fixed';
    let idleFrom = 0, idleTo = 0;

    function clearSurface() {
      owner.clip.style.removeProperty('transform');
      owner.button.style.removeProperty('transform');
      owner.label.style.removeProperty('transform');
      offsetY = insetX = 0;
    }

    function paint(next, offset, inset) {
      if (next !== owner) {
        const focused = document.activeElement === owner.button;
        clearSurface();
        owner = next;
        endSlot.toggleAttribute('data-floating', next === end);
        home.clip.toggleAttribute('inert', next === end);
        if (focused) next.button.focus({ preventScroll: true });
      }
      if (offset !== offsetY) {
        owner.clip.style.transform = translate(0, offset);
        offsetY = offset;
      }
      if (inset !== insetX) {
        owner.button.style.transform = translate(inset);
        owner.label.style.transform = translate(-inset / 2);
        insetX = inset;
      }
    }

    function measure() {
      const rect = row.getBoundingClientRect();
      if (!rect.width) return null;
      const style = getComputedStyle(home.button);
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      return {
        top: rect.top + window.scrollY, end: marker.getBoundingClientRect().bottom + window.scrollY,
        mainTop: endSlot.parentElement.getBoundingClientRect().top + window.scrollY,
        width: rect.width, height: rect.height, header: (header?.offsetHeight ?? 0) + 8,
        compact: Math.min(rect.width, home.button.firstElementChild.offsetWidth + padding
          + home.button.offsetWidth - home.button.clientWidth),
      };
    }

    function queue() {
      if (frame == null && mobile.matches && !locked) frame = window.requestAnimationFrame(update);
    }
    function settle(onLift = false) {
      window.clearTimeout(idleTimer);
      if (touching || locked || !mobile.matches || home.button.getAttribute('aria-expanded') === 'true') return;
      // Decide at lift, before momentum can change the midpoint decision. Paint
      // on the pending display frame even if touchend and scrollend arrive together.
      consumeScroll(Math.max(0, window.scrollY), true);
      if (!onLift) releasedZone = null;
      queue();
    }
    function scrollEnd() {
      settle();
    }
    function newInput() {
      releasedZone = null;
    }
    function touchStart() {
      newInput();
      window.clearTimeout(idleTimer);
      touching = true;
    }
    function touchEnd(event) {
      if (!touching || event.touches.length) return;
      touching = false;
      settle(true);
    }
    function scroll() {
      if (!mobile.matches || locked) return;
      const y = window.scrollY;
      if (!dirty && !pinDirty && !reset && y > idleFrom && y < idleTo) {
        acceptedY = y;
        return;
      }
      inputPending = true;
      queue();
      if (!touching) {
        window.clearTimeout(idleTimer);
        idleTimer = window.setTimeout(settle, SCROLL_IDLE_MS);
      }
    }

    function consumeScroll(raw, released) {
      inputPending = false;
      if (dirty) { layout = measure(); dirty = false; }
      if (!layout) return;
      if (pinDirty) { pinY = fixedAnchorRef.current.getBoundingClientRect().top; pinDirty = false; }
      const previous = acceptedY ?? raw;
      const y = reset || raw === 0 ? raw : Math.max(raw - SLOP, Math.min(raw + SLOP, previous));
      acceptedY = y;
      const room = Math.max(1, pinY - layout.header);
      const topEnd = Math.max(1, layout.top - layout.header);
      const topSpan = Math.max(1, Math.min(topEnd, 280, room * 0.4));
      const topStart = topEnd - topSpan;
      const endStart = layout.end - pinY;
      const endSpan = Math.max(1, Math.min(260, room * 0.4));
      const short = endStart <= topEnd;
      const instant = reset || reduced.matches || short || raw >= layout.end + layout.height;
      placeImmediately ||= instant;
      reset = false;
      const upper = clamp((y - topStart) / topSpan);
      const lower = clamp((y - endStart) / endSpan);
      const upperDelta = upper - clamp((previous - topStart) / topSpan);
      const lowerDelta = lower - clamp((previous - endStart) / endSpan);
      const zone = upper > 0 && upper < 1 ? 'upper' : lower > 0 && lower < 1 ? 'lower' : null;
      if (releasedZone !== zone) releasedZone = null;

      if (instant) {
        departure = Number(!short && upper >= 0.5);
        landing = Number(lower >= 0.5);
      } else {
        if (upper === 0 || upper === 1) {
          departure = upper;
        } else if (releasedZone !== 'upper' && upperDelta &&
            (upperDelta > 0 ? departure < 1 : departure > 0)) {
          departure = drag(departure, upperDelta);
        }
        if (lower === 0 || lower === 1) landing = lower;
        else if (releasedZone !== 'lower' && lowerDelta &&
            (lowerDelta > 0 ? landing < 1 : landing > 0)) {
          landing = drag(landing, lowerDelta);
        }
        if (released) {
          departure = Math.round(departure);
          landing = Math.round(landing);
          // Momentum from this touch must not reopen the transition we just settled.
          releasedZone = zone;
        }
      }

      // Native scrolling carries the two anchors outside the gesture ranges.
      idleFrom = idleTo = raw;
      if (short || (departure === 0 && y <= topStart)) {
        idleFrom = -Infinity; idleTo = short ? Infinity : topStart - SLOP;
      } else if (departure === 1 && y >= topEnd && y <= endStart && !landing) {
        idleFrom = topEnd + SLOP; idleTo = endStart - SLOP;
      } else if (landing === 1 && y >= endStart + endSpan) {
        idleFrom = endStart + endSpan + SLOP; idleTo = Infinity;
      }
    }

    function update(now = performance.now()) {
      frame = null;
      if (!mobile.matches || locked || home.button.getAttribute('aria-expanded') === 'true') return;
      const raw = Math.max(0, window.scrollY);
      if (inputPending) consumeScroll(raw, false);
      if (!layout) return;
      const instant = placeImmediately;
      placeImmediately = false;
      const rowTop = layout.top - raw;
      const dockTop = Math.max(layout.mainTop - raw, Math.min(pinY, layout.end - raw));
      const direction = Math.sign(departure - travel.position);
      if (!instant && direction && launch?.direction !== direction) {
        // The last painted transform on the native row or sticky dock gives us the
        // current rect even if the page scrolled between two animation frames.
        const top = (owner === home ? rowTop : dockTop) + offsetY;
        launch = { direction, progress: travel.position, top: Math.max(0, top), inset: insetX };
      }
      const travelRate = departure === 0 ? 30 : departure === 1 ? 24 : 36;
      const dockRate = landing === 0 || landing === 1 ? 20 : 36;
      const traveling = follow(travel, departure, now, travelRate, instant);
      const docking = follow(dock, landing, now, dockRate, instant);
      const dockInset = (layout.width - layout.compact) * (1 - dock.position);
      if (travel.position === 0 || travel.position === 1) {
        launch = null;
        if (travel.position === 0) paint(home, 0, 0);
        else paint(end, 0, dockInset);
      } else {
        const outward = launch.direction > 0;
        const target = outward ? 1 : 0;
        const fraction = clamp((travel.position - launch.progress) / (target - launch.progress));
        const anchor = outward ? dockTop : rowTop;
        const offset = (launch.top - anchor) * (1 - fraction);
        const inset = launch.inset + ((outward ? dockInset : 0) - launch.inset) * fraction;
        // Ride the sticky surface on the way down. On return, the actual catalog
        // row is the upper bound, including while Safari scrolls asynchronously.
        paint(outward ? end : home, outward ? offset : Math.max(0, offset), inset);
      }
      if (traveling || docking) queue();
    }

    function invalidate() { inputPending = dirty = pinDirty = true; queue(); }
    function viewportMoved() { inputPending = pinDirty = true; queue(); }
    function restore() {
      newInput();
      window.clearTimeout(idleTimer);
      reset = true;
      if (!mobile.matches) paint(home, 0, 0);
      invalidate();
    }
    const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(invalidate) : null;
    for (const node of [row.parentElement, home.button.firstElementChild, endSlot.parentElement, header, document.body]) {
      if (node) sizes?.observe(node);
    }
    const changes = sizes ? null : new MutationObserver(invalidate);
    changes?.observe(endSlot.parentElement, { childList: true, subtree: true, characterData: true });
    if (changes) endSlot.parentElement.addEventListener('load', invalidate, true);
    const lock = new MutationObserver(() => {
      const next = document.body.style.position === 'fixed';
      if (next === locked) return;
      locked = next;
      restore();
    });
    lock.observe(document.body, { attributes: true, attributeFilter: ['style'] });
    for (const media of [mobile, reduced]) {
      if (media.addEventListener) media.addEventListener('change', restore);
      else media.addListener(restore);
    }
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('touchstart', touchStart, { passive: true, capture: true });
    window.addEventListener('touchend', touchEnd, { passive: true, capture: true });
    window.addEventListener('touchcancel', touchEnd, { passive: true, capture: true });
    window.addEventListener('wheel', newInput, { passive: true });
    window.addEventListener('keydown', newInput);
    document.addEventListener('scrollend', scrollEnd);
    window.addEventListener('resize', sizes ? viewportMoved : invalidate);
    window.addEventListener('pageshow', restore);
    viewport?.addEventListener('resize', viewportMoved);
    viewport?.addEventListener('scroll', viewportMoved);
    restoreEntry.current = restore;
    update();
    return () => {
      restoreEntry.current = null;
      window.clearTimeout(idleTimer);
      if (frame != null) window.cancelAnimationFrame(frame);
      sizes?.disconnect();
      changes?.disconnect();
      if (changes) endSlot.parentElement?.removeEventListener('load', invalidate, true);
      lock.disconnect();
      for (const media of [mobile, reduced]) {
        if (media.removeEventListener) media.removeEventListener('change', restore);
        else media.removeListener(restore);
      }
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('touchstart', touchStart, true);
      window.removeEventListener('touchend', touchEnd, true);
      window.removeEventListener('touchcancel', touchEnd, true);
      window.removeEventListener('wheel', newInput);
      window.removeEventListener('keydown', newInput);
      document.removeEventListener('scrollend', scrollEnd);
      window.removeEventListener('resize', sizes ? viewportMoved : invalidate);
      window.removeEventListener('pageshow', restore);
      viewport?.removeEventListener('resize', viewportMoved);
      viewport?.removeEventListener('scroll', viewportMoved);
      home.clip.removeAttribute('inert');
      endSlot.removeAttribute('data-floating');
      clearSurface();
    };
  }, [endSlot, endMarker, topRef, floatingRef, fixedAnchorRef]);
  useBrowserLayoutEffect(() => { restoreEntry.current?.(); }, [scrollKey]);
}
