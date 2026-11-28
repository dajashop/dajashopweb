import { useEffect, useLayoutEffect, useRef } from 'react';

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const FLIGHT_MS = 320;
const DOCK_DISTANCE = 272;
const DOCK_RESPONSE_MS = 56;
const smooth = value => value * value * (3 - 2 * value);
const mix = (from, to, progress) => from + (to - from) * progress;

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
    let geometry, flight, lastPose, lastTime, lastY, atTop;
    let dock = 0;
    let dockVelocity = 0;
    let viewportWidth = window.innerWidth;
    let bodyLocked = document.body.style.position === 'fixed';
    let frame = null;
    let dirty = true;
    let pinDirty = true;
    let reset = true;
    let paintedTransform;
    let paintedScale;

    function measure() {
      const start = top.getBoundingClientRect();
      const slot = endSlot.getBoundingClientRect();
      const y = window.scrollY;
      if (!start.width || !slot.width) return null;
      const style = window.getComputedStyle(button);
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      return {
        startY: start.top + y, startRight: start.right, startWidth: start.width,
        endY: marker.getBoundingClientRect().bottom + y, right: slot.right, width: slot.width,
        mainY: main.getBoundingClientRect().top + y,
        compact: Math.min(slot.width, content.offsetWidth + button.offsetWidth - button.clientWidth + padding),
        edge: (header?.offsetHeight ?? 0) + 6,
      };
    }

    function setFloating(active) {
      if (endSlot.hasAttribute('data-floating') === active) return;
      const transferFocus = document.activeElement === (active ? top : button);
      endSlot.toggleAttribute('data-floating', active);
      top.inert = active;
      if (transferFocus) (active ? button : top).focus({ preventScroll: true });
    }

    function update(now) {
      frame = null;
      if (!mobile.matches || bodyLocked || button.getAttribute('aria-expanded') === 'true') return;
      const layoutChanged = dirty;
      const viewportChanged = pinDirty;
      if (dirty) {
        geometry = measure();
        dirty = false;
        pinDirty = true;
      }
      if (!geometry) return;
      const g = geometry;
      if (pinDirty) {
        g.pinY = pin.getBoundingClientRect().top;
        pinDirty = false;
      }
      const y = window.scrollY;
      const restoredAfterResize = layoutChanged && Math.abs(y - lastY) > window.innerHeight;
      const instant = reset || reduced.matches || restoredAfterResize;
      reset = false;
      const elapsed = lastTime === undefined ? 0 : Math.max(0, Math.min(64, now - lastTime));
      lastTime = now;
      lastY = y;

      const startY = g.startY - y;
      const endY = g.endY - y;
      const shortList = g.endY - g.startY <= g.pinY - g.edge;
      const nextTop = shortList || y <= 0 || startY >= g.edge + (atTop === false ? 6 : 0);
      // Through the middle of a long list, CSS alone keeps the compact button pinned.
      if (!layoutChanged && !viewportChanged && !instant && !flight && atTop === false && !nextTop &&
          dock === 0 && endY - g.pinY >= DOCK_DISTANCE) return;
      // Sticky positioning carries the button past the newsletter boundary natively.
      const stickyY = Math.max(g.mainY - y, Math.min(g.pinY, endY));
      const proximity = Math.max(0, Math.min(1, 1 - (endY - g.pinY) / DOCK_DISTANCE));
      const targetDock = reduced.matches ? Number(endY <= g.pinY) : smooth(proximity);
      if (instant) {
        dock = targetDock;
        dockVelocity = 0;
      } else if (dock !== targetDock || dockVelocity !== 0) {
        // Exact critically damped motion for this frame interval. Reversing a swipe
        // changes the destination while preserving the current width and velocity.
        const dt = dockVelocity === 0 ? Math.min(elapsed, 16) : elapsed;
        const offset = dock - targetDock;
        const rate = dockVelocity + offset / DOCK_RESPONSE_MS;
        const decay = Math.exp(-dt / DOCK_RESPONSE_MS);
        dock = targetDock + (offset + rate * dt) * decay;
        dockVelocity = (dockVelocity - rate * dt / DOCK_RESPONSE_MS) * decay;
        if (Math.abs(dock - targetDock) < 0.001 && Math.abs(dockVelocity) * DOCK_RESPONSE_MS < 0.001) {
          dock = targetDock;
          dockVelocity = 0;
        }
      }
      const compactPose = { right: g.right, y: stickyY, width: mix(g.compact, g.width, dock) };
      const topPose = { right: g.startRight, y: startY, width: g.startWidth };

      if (instant || shortList) {
        flight = null;
      } else if (atTop !== undefined && nextTop !== atTop) {
        const from = lastPose ?? (nextTop ? compactPose : { ...topPose, y: Math.max(startY, g.edge) });
        const distance = Math.hypot(from.y - (nextTop ? startY : stickyY), from.right - (nextTop ? g.startRight : g.right));
        flight = { from, time: now, duration: FLIGHT_MS * Math.max(0.36, Math.min(1, distance / Math.max(1, g.pinY - g.edge))) };
      }
      atTop = nextTop;
      let pose = atTop ? topPose : compactPose;
      if (flight) {
        const t = Math.min(1, (now - flight.time) / flight.duration);
        if (t < 1) {
          const eased = smooth(t);
          pose = {
            right: mix(flight.from.right, pose.right, eased),
            y: mix(flight.from.y, pose.y, eased),
            width: mix(flight.from.width, pose.width, eased),
          };
          queue();
        } else {
          flight = null;
        }
      }
      if (atTop && !flight) {
        setFloating(false);
        if (lastPose) {
          button.style.removeProperty('transform');
          content.style.removeProperty('transform');
          paintedTransform = paintedScale = undefined;
        }
        lastPose = null;
        return;
      }
      setFloating(true);
      // Scale the hit target and counter-scale the label to keep the text and icon crisp.
      const scale = pose.width / g.width;
      const transform = `translate3d(${pose.right - g.right}px, ${pose.y - stickyY}px, 0) scaleX(${scale})`;
      if (paintedTransform !== transform) {
        button.style.transform = transform;
        paintedTransform = transform;
      }
      if (paintedScale !== scale) {
        content.style.transform = scale === 1 ? '' : `scaleX(${1 / scale})`;
        paintedScale = scale;
      }
      lastPose = pose;
      if (dock !== targetDock || dockVelocity !== 0) queue();
    }

    function queue() {
      if (mobile.matches && frame === null) frame = window.requestAnimationFrame(update);
    }
    function invalidate() {
      dirty = true;
      queue();
    }
    function moveViewport() {
      pinDirty = true;
      queue();
    }
    function resizeViewport() {
      // Mobile browser chrome changes the bottom inset without changing catalog width.
      if (window.innerWidth === viewportWidth) {
        moveViewport();
        return;
      }
      viewportWidth = window.innerWidth;
      invalidate();
    }
    function restore() {
      reset = true;
      invalidate();
    }

    const sizes = new ResizeObserver(invalidate);
    for (const node of [top, content, endSlot, main, header, document.body]) {
      if (node) sizes.observe(node);
    }
    const lock = new MutationObserver(() => {
      const locked = document.body.style.position === 'fixed';
      if (locked === bodyLocked) return;
      bodyLocked = locked;
      if (!locked) restore();
    });
    lock.observe(document.body, { attributes: true, attributeFilter: ['style'] });
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', resizeViewport);
    window.addEventListener('pageshow', restore);
    viewport?.addEventListener('resize', moveViewport);
    viewport?.addEventListener('scroll', moveViewport);
    mobile.addEventListener('change', restore);
    reduced.addEventListener('change', restore);
    restoreEntry.current = restore;
    update(performance.now());
    // Catalog history restoration runs in the parent's layout effect.
    restore();
    return () => {
      restoreEntry.current = null;
      if (frame !== null) window.cancelAnimationFrame(frame);
      sizes.disconnect();
      lock.disconnect();
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', resizeViewport);
      window.removeEventListener('pageshow', restore);
      viewport?.removeEventListener('resize', moveViewport);
      viewport?.removeEventListener('scroll', moveViewport);
      mobile.removeEventListener('change', restore);
      reduced.removeEventListener('change', restore);
      endSlot.removeAttribute('data-floating');
      top.inert = false;
      button.style.removeProperty('transform');
      content.style.removeProperty('transform');
    };
  }, [endSlot, endMarker, topRef, floatingRef, fixedAnchorRef]);
  useBrowserLayoutEffect(() => {
    restoreEntry.current?.();
  }, [scrollKey]);
}
