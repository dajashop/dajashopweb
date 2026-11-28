import { useEffect, useLayoutEffect, useRef } from 'react';

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const FLIGHT_MS = 250;
const DOCK_DISTANCE = 160;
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
      if (!mobile.matches || document.body.style.position === 'fixed' || button.getAttribute('aria-expanded') === 'true') return;
      const layoutChanged = dirty || pinDirty;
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
      const elapsed = lastTime === undefined ? 16 : Math.max(0, Math.min(40, now - lastTime));
      lastTime = now;
      lastY = y;

      const startY = g.startY - y;
      const endY = g.endY - y;
      const shortList = g.endY - g.startY <= g.pinY - g.edge;
      const nextTop = shortList || y <= 0 || startY >= g.edge + (atTop === false ? 6 : 0);
      // Through the middle of a long list, CSS alone keeps the compact button pinned.
      if (!layoutChanged && !instant && !flight && atTop === false && !nextTop &&
          dock === 0 && endY - g.pinY >= DOCK_DISTANCE) return;
      // Sticky positioning carries the button past the newsletter boundary natively.
      const stickyY = Math.max(g.mainY - y, Math.min(g.pinY, endY));
      const proximity = Math.max(0, Math.min(1, 1 - (endY - g.pinY) / DOCK_DISTANCE));
      const targetDock = reduced.matches ? Number(endY <= g.pinY) : smooth(proximity);
      dock = instant ? targetDock : mix(dock, targetDock, 1 - Math.exp(-elapsed / 32));
      if (Math.abs(targetDock - dock) < 0.001) dock = targetDock;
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
          button.style.removeProperty('--fd-inverse-scale');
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
        button.style.setProperty('--fd-inverse-scale', 1 / scale);
        paintedScale = scale;
      }
      lastPose = pose;
      if (dock !== targetDock) queue();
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
    function restore() {
      reset = true;
      invalidate();
    }

    const sizes = new ResizeObserver(invalidate);
    for (const node of [top, content, endSlot, main, header, document.body]) {
      if (node) sizes.observe(node);
    }
    const lock = new MutationObserver(restore);
    lock.observe(document.body, { attributes: true, attributeFilter: ['style'] });
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', invalidate);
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
      window.removeEventListener('resize', invalidate);
      window.removeEventListener('pageshow', restore);
      viewport?.removeEventListener('resize', moveViewport);
      viewport?.removeEventListener('scroll', moveViewport);
      mobile.removeEventListener('change', restore);
      reduced.removeEventListener('change', restore);
      endSlot.removeAttribute('data-floating');
      top.inert = false;
      button.style.removeProperty('transform');
      button.style.removeProperty('--fd-inverse-scale');
    };
  }, [endSlot, endMarker, topRef, floatingRef, fixedAnchorRef]);
  useBrowserLayoutEffect(() => {
    restoreEntry.current?.();
  }, [scrollKey]);
}
