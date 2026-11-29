import { useEffect, useLayoutEffect, useRef } from 'react';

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

function distanceAlong(start, progress) {
  const destination = start.direction > 0 ? 1 : 0;
  return clamp((progress - start.progress) / (destination - start.progress));
}

// The surface and the label are translated separately so type and corners keep their shape.
function transforms(offsetY, inset) {
  return [translate(0, offsetY), translate(inset), translate(-inset / 2)];
}

function surface(button) {
  return { clip: button.parentElement, button, layers: [button.parentElement, button, button.firstElementChild] };
}

function bounds({ clip, button }) {
  const outer = clip.getBoundingClientRect();
  const inner = button.getBoundingClientRect();
  return { top: outer.top, width: Math.max(0, outer.right - Math.max(outer.left, inner.left)) };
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
    let animations = [];
    let applied = [];
    let layout, acceptedY, frame, pinY, launch, dockDrag;
    let departure = 0;
    let landing = 0;
    let touching = false;
    let releasedZone = null;
    let idleTimer;
    let dirty = true;
    let pinDirty = true;
    let reset = true;
    let locked = document.body.style.position === 'fixed';
    let idleFrom = 0, idleTo = 0;

    function cancel() {
      for (const animation of animations) animation.cancel();
      animations = [];
    }

    function paint(next, offset, inset, duration, instant) {
      const changed = next !== owner;
      const target = transforms(offset, inset);
      if (!changed && !instant && target.every((value, i) => value === applied[i])) return;
      const following = !changed && !instant && !duration && !animations.length &&
        (departure > 0 && departure < 1 || landing > 0 && landing < 1);
      let from;
      if (changed) {
        const old = !instant && duration && bounds(owner);
        const focused = document.activeElement === owner.button;
        cancel();
        owner.clip.removeAttribute('data-moving');
        owner.clip.removeAttribute('data-following');
        for (const layer of owner.layers) layer.style.removeProperty('transform');
        owner = next;
        endSlot.toggleAttribute('data-floating', next === end);
        home.clip.toggleAttribute('inert', next === end);
        if (old) {
          const base = next.clip.getBoundingClientRect();
          const delta = old.top - base.top;
          // The returning control is a child of its actual row. Both ends of its
          // transform are at or below that row, even during asynchronous Safari scrolling.
          from = transforms(next === home ? Math.max(0, delta) : delta, Math.max(0, base.width - old.width));
        }
        if (focused) next.button.focus({ preventScroll: true });
      } else if (duration && !instant) {
        from = animations.length || next.clip.hasAttribute('data-following')
          ? next.layers.map(layer => getComputedStyle(layer).transform)
          : applied;
      }
      if (!changed) cancel();
      next.clip.toggleAttribute('data-following', following);
      next.clip.toggleAttribute('data-moving', offset !== 0 || inset !== 0 || Boolean(duration));
      next.layers.forEach((layer, i) => {
        layer.style.transform = target[i] === 'none' ? '' : target[i];
        if (!instant && duration && from?.[i] && from[i] !== target[i] && layer.animate) {
          animations.push(layer.animate([{ transform: from[i] }, { transform: target[i] }], {
            duration, easing: 'cubic-bezier(.22,.65,.32,1)',
          }));
        }
      });
      applied = target;
      const last = animations[animations.length - 1];
      if (last) last.onfinish = () => {
        if (!animations.includes(last)) return;
        animations = [];
        next.clip.removeAttribute('data-moving');
      };
      else if (!offset && !inset) next.clip.removeAttribute('data-moving');
    }

    function measure() {
      const rect = row.getBoundingClientRect();
      if (!rect.width) return null;
      const style = getComputedStyle(home.button);
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      return {
        top: rect.top + window.scrollY, end: marker.getBoundingClientRect().bottom + window.scrollY,
        width: rect.width, header: (header?.offsetHeight ?? 0) + 8,
        compact: Math.min(rect.width, home.button.firstElementChild.offsetWidth + padding
          + home.button.offsetWidth - home.button.clientWidth),
      };
    }

    function queue() {
      if (frame == null && mobile.matches && !locked) frame = window.requestAnimationFrame(() => update());
    }
    function settle(onLift = false) {
      window.clearTimeout(idleTimer);
      if (touching || locked || !mobile.matches) return;
      // Include the final scroll sample even when touchend precedes the queued frame.
      if (frame != null) window.cancelAnimationFrame(frame);
      update(true);
      if (!onLift) releasedZone = null;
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
      queue();
      if (!touching) {
        window.clearTimeout(idleTimer);
        idleTimer = window.setTimeout(settle, SCROLL_IDLE_MS);
      }
    }

    function update(released = false) {
      frame = null;
      if (!mobile.matches || locked || home.button.getAttribute('aria-expanded') === 'true') return;
      const resized = dirty;
      if (dirty) { layout = measure(); dirty = false; }
      if (!layout) return;
      if (pinDirty) { pinY = fixedAnchorRef.current.getBoundingClientRect().top; pinDirty = false; }
      const raw = Math.max(0, window.scrollY);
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
      const instant = reset || raw === 0 || reduced.matches || short ||
        (resized && Math.abs(raw - previous) > window.innerHeight);
      reset = false;
      const upper = clamp((y - topStart) / topSpan);
      const lower = clamp((y - endStart) / endSpan);
      const upperDelta = upper - clamp((previous - topStart) / topSpan);
      const lowerDelta = lower - clamp((previous - endStart) / endSpan);
      const loss = layout.width - layout.compact;
      const oldDeparture = departure;
      const oldLanding = landing;
      let duration = 0;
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
          const direction = Math.sign(upperDelta);
          if (launch?.direction !== direction) {
            const visible = bounds(owner);
            launch = { ...visible, progress: departure, direction };
          }
          departure = drag(departure, upperDelta);
        }
        if (lower === 0 || lower === 1) landing = lower;
        else if (releasedZone !== 'lower' && lowerDelta &&
            (lowerDelta > 0 ? landing < 1 : landing > 0)) {
          const direction = Math.sign(lowerDelta);
          if (dockDrag?.direction !== direction) {
            const width = owner === end ? bounds(end).width : layout.compact + loss * landing;
            dockDrag = { width, progress: landing, direction };
          }
          landing = drag(landing, lowerDelta);
        }
        if (released) {
          departure = Math.round(departure);
          landing = Math.round(landing);
          // Momentum from this touch must not reopen the transition we just settled.
          releasedZone = zone;
        }
        if (oldDeparture !== departure && (departure === 0 || departure === 1)) {
          duration = departure === 0 ? 165 : 215;
        }
        if (owner === end && landing !== oldLanding && (landing === 0 || landing === 1)) duration = 245;
      }

      // Logical progress decides the midpoint. The sampled geometry only controls
      // how the new drag continues visually when a previous snap is interrupted.
      if (departure === 0 || departure === 1) launch = undefined;
      if (landing === 0 || landing === 1) dockDrag = undefined;
      if (departure === 1) {
        let width = layout.compact + loss * landing;
        if (dockDrag) {
          const destination = dockDrag.direction > 0 ? layout.width : layout.compact;
          width = dockDrag.width + (destination - dockDrag.width) * distanceAlong(dockDrag, landing);
        }
        paint(end, 0, Math.max(0, layout.width - width), duration, instant);
      } else {
        let offset = 0;
        let inset = 0;
        if (departure > 0 && launch) {
          const outward = launch.direction > 0;
          const fraction = distanceAlong(launch, departure);
          const destination = outward ? pinY : layout.top - y;
          const screen = launch.top + (destination - launch.top) * fraction;
          offset = Math.max(0, screen - (layout.top - raw));
          const targetWidth = outward ? layout.compact : layout.width;
          inset = Math.max(0, layout.width - (launch.width + (targetWidth - launch.width) * fraction));
        }
        paint(home, offset, inset, duration, instant);
      }

      // Outside the two gesture ranges, scrolling and settling need no JS frames.
      idleFrom = idleTo = raw;
      if (short || (departure === 0 && y <= topStart)) {
        idleFrom = -Infinity; idleTo = short ? Infinity : topStart - SLOP;
      } else if (departure === 1 && y >= topEnd && y <= endStart && !landing) {
        idleFrom = topEnd + SLOP; idleTo = endStart - SLOP;
      } else if (landing === 1 && y >= endStart + endSpan) {
        idleFrom = endStart + endSpan + SLOP; idleTo = Infinity;
      }
    }

    function invalidate() { dirty = pinDirty = true; queue(); }
    function viewportMoved() { pinDirty = true; queue(); }
    function restore() {
      newInput();
      window.clearTimeout(idleTimer);
      reset = true;
      if (!mobile.matches) paint(home, 0, 0, 0, true);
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
    restore();
    return () => {
      restoreEntry.current = null;
      window.clearTimeout(idleTimer);
      if (frame != null) window.cancelAnimationFrame(frame);
      cancel();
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
      owner.clip.removeAttribute('data-moving');
      owner.clip.removeAttribute('data-following');
      for (const layer of owner.layers) layer.style.removeProperty('transform');
    };
  }, [endSlot, endMarker, topRef, floatingRef, fixedAnchorRef]);
  useBrowserLayoutEffect(() => { restoreEntry.current?.(); }, [scrollKey]);
}
