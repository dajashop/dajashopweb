import { useEffect, useLayoutEffect, useRef } from 'react';
import { advanceScrollMotion } from '../utils/scrollMotion.js';

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const SLOP = 5;
const COMMIT_DISTANCE = 0.3;
const UPPER_DRAG_PX = 80;
const SCROLL_IDLE_MS = 140;
const clamp = n => Math.min(1, Math.max(0, n));
const translate = (x, y = 0) => (x || y) ? `translate3d(${x}px, ${y}px, 0)` : 'none';

function createGesture() {
  return { rest: 0, goal: 0, distance: 0, direction: 0 };
}

function settleTrack(track, endpoint) {
  track.rest = track.goal = endpoint;
  track.distance = track.direction = 0;
}

function drag(track, band, delta, shown) {
  if (band === 0 || band === 1) {
    settleTrack(track, band);
    return;
  }
  if (!delta) return;
  // Measure finger travel from the committed end independently of spring lag.
  const distance = track.distance + (track.rest === 0 ? delta : -delta);
  if (distance <= 0 || distance >= COMMIT_DISTANCE - 1e-9) {
    settleTrack(track, distance <= 0 ? track.rest : 1 - track.rest);
    return;
  }
  const direction = Math.sign(delta);
  const from = direction === track.direction ? track.goal : shown;
  track.goal = clamp(from + delta);
  track.distance = distance;
  track.direction = direction;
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
    let sampledY = 0;
    const upperGesture = createGesture();
    const lowerGesture = createGesture();
    const travel = { position: 0, velocity: 0, lastTime: null };
    const narrow = { position: 0, velocity: 0, lastTime: null };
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
      if (frame == null && mobile.matches && !locked) {
        // Start a fresh motion on this display's clock, including 120 Hz screens.
        const now = document.timeline?.currentTime ?? performance.now();
        travel.lastTime ??= now;
        narrow.lastTime ??= now;
        frame = window.requestAnimationFrame(update);
      }
    }
    function settle(onLift = false) {
      window.clearTimeout(idleTimer);
      if (touching || locked || !mobile.matches || home.button.getAttribute('aria-expanded') === 'true') return;
      // Decide at lift, before momentum can change the gesture decision. Paint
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
      const y = Math.max(0, window.scrollY);
      sampledY = y;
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
      sampledY = raw;
      const previousLayout = layout;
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
      // Keep the activation area near the row, but commit after at most 24px of drag.
      const upperDragSpan = Math.min(topSpan, UPPER_DRAG_PX);
      const endStart = layout.end - pinY;
      const endSpan = Math.max(1, Math.min(260, room * 0.4));
      const short = endStart <= topEnd;
      const restorePosition = reset || short || raw >= layout.end + layout.height;
      placeImmediately ||= restorePosition || reduced.matches;
      reset = false;
      const upper = clamp((y - topStart) / topSpan);
      const lower = clamp((y - endStart) / endSpan);
      const upperDelta = (upper - clamp((previous - topStart) / topSpan)) * topSpan / upperDragSpan;
      const lowerDelta = lower - clamp((previous - endStart) / endSpan);
      const zone = upper > 0 && upper < 1 ? 'upper' : lower > 0 && lower < 1 ? 'lower' : null;
      if (restorePosition) {
        releasedZone = null;
        settleTrack(upperGesture, Number(!short && upper * topSpan >= upperDragSpan * COMMIT_DISTANCE));
        settleTrack(lowerGesture, Number(lower >= COMMIT_DISTANCE));
      } else {
        // Safari's toolbar can resize the viewport while the finger stands still.
        // Only scroll input or a change to the catalog itself can move a gesture.
        const reflow = layout !== previousLayout && (layout.top !== previousLayout?.top ||
          layout.end !== previousLayout?.end || layout.width !== previousLayout?.width);
        if (y !== previous || reflow) {
          if (releasedZone !== zone) releasedZone = null;
          if (releasedZone !== 'upper') drag(upperGesture, upper, upperDelta, travel.position);
          if (releasedZone !== 'lower') drag(lowerGesture, lower, lowerDelta, 1 - narrow.position);
        }
        if (released) {
          settleTrack(upperGesture, upperGesture.rest);
          settleTrack(lowerGesture, lowerGesture.rest);
          // Momentum from this touch must not reopen the transition we just settled.
          releasedZone = zone;
        }
      }

      // Native scrolling carries the two anchors outside the gesture ranges.
      idleFrom = idleTo = raw;
      if (short || (upperGesture.goal === 0 && y <= topStart)) {
        idleFrom = -Infinity; idleTo = short ? Infinity : topStart - SLOP;
      } else if (upperGesture.goal === 1 && y >= topEnd && y <= endStart && !lowerGesture.goal) {
        idleFrom = topEnd + SLOP; idleTo = endStart - SLOP;
      } else if (lowerGesture.goal === 1 && y >= endStart + endSpan) {
        idleFrom = endStart + endSpan + SLOP; idleTo = Infinity;
      }
    }

    function update(now = performance.now()) {
      frame = null;
      if (!mobile.matches || locked || home.button.getAttribute('aria-expanded') === 'true') return;
      if (inputPending) consumeScroll(Math.max(0, window.scrollY), false);
      if (!layout) return;
      const instant = placeImmediately;
      placeImmediately = false;
      let rowTop = layout.top - sampledY;
      const dockTop = Math.max(layout.mainTop - sampledY, Math.min(pinY, layout.end - sampledY));
      const departure = reduced.matches ? upperGesture.rest : upperGesture.goal;
      const landing = reduced.matches ? lowerGesture.rest : lowerGesture.goal;
      const previousProgress = travel.position;
      const direction = Math.sign(departure - previousProgress);
      const travelRate = departure === 0 || departure === 1 ? 23 : 36;
      const dockRate = landing === 0 || landing === 1 ? 20 : 36;
      const widthRate = departure === 1 && previousProgress === 1 ? dockRate : travelRate;
      const traveling = follow(travel, departure, now, travelRate, instant);
      // Animate a single width even if a fling crosses both gesture bands in one frame.
      const resizing = follow(narrow, departure * (1 - landing), now, widthRate, instant);
      const inset = (layout.width - layout.compact) * narrow.position;
      const inTransit = travel.position > 0 && travel.position < 1;
      if (inTransit && direction && launch?.direction !== direction) {
        // Sample the actual handoff once. Safari's sticky surface may already
        // have moved since the last scroll event or toolbar resize.
        const top = owner.clip.getBoundingClientRect().top;
        if (direction < 0) {
          rowTop = row.getBoundingClientRect().top;
          layout.top = rowTop + window.scrollY;
          launch = { direction, top, gap: Math.max(0, top - rowTop) };
        } else {
          launch = { direction, top: Math.max(0, top), progress: previousProgress };
        }
      }
      if (!inTransit) {
        launch = null;
        paint(travel.position === 0 ? home : end, 0, inset);
      } else if (launch.direction > 0) {
        const fraction = clamp((travel.position - launch.progress) / (1 - launch.progress));
        const top = launch.top + (dockTop - launch.top) * fraction;
        paint(end, Math.max(rowTop, top) - dockTop, inset);
      } else {
        // Work on the real row all the way home. Scroll can close part of the
        // gap between frames; only animate the distance that is still visible.
        const remainingGap = Math.min(launch.gap, Math.max(0, launch.top - rowTop));
        const offset = remainingGap * (travel.position / previousProgress);
        launch.gap = offset;
        launch.top = rowTop + offset;
        paint(home, offset, inset);
      }
      if (traveling || resizing) queue();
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
