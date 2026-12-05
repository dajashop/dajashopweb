import {
  cachedResource, catalogAffected, catalogFallback, catalogInvalidationEvent, catalogRequestPending, changedListingCards,
  currentCatalogPrice, handleCatalogInvalidation, invalidateCatalogResource, listingPreview,
  rememberListingPreview, rememberResource, requestResource, restoreCatalogResource, staleCatalog,
} from '../services/catalogResourceCache.js';
import { backgroundCatalogAllowed, beginCatalogForeground, waitForCatalogPriority, preloadCatalogImages } from '../services/catalogPreparation.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { catalogApi, subscribePublicCatalogRealtime, subscribeStaffCatalogRealtime } from '../services/dajaPlatform.js';
import { usePageData } from '../ssr/PageData.jsx';
import { useConsent } from '../context/ConsentContext.jsx';
import { persistentCatalogKey } from '../services/catalogDiskCache.js';

const listingKey = (route, admin) => `${admin ? 'admin' : 'listing'}:${route}`;
function requestListing(route, admin, signal, { force = false, revalidate = false, previous } = {}) {
  const key = listingKey(route, admin);
  const cards = (previous || cachedResource(key) || listingPreview(key))?.items;
  return requestResource(key,
    requestSignal => admin ? catalogApi.adminListing(route, requestSignal, cards) : catalogApi.listing(route, requestSignal, force, cards),
    { signal, force, revalidate });
}
export default function usePublicListing(route, seedField, enabled = true, includeHiddenForAdmin = false) {
  const page = usePageData();
  const { hasDecision, preferencesAllowed } = useConsent();
  const staffLive = includeHiddenForAdmin && hasDecision;
  const previewAllowed = useRef(preferencesAllowed);
  useEffect(() => { previewAllowed.current = preferencesAllowed; }, [preferencesAllowed]);
  const seed = page?.data?.[seedField];
  const cacheKey = listingKey(route, includeHiddenForAdmin);
  const retainedFirstPage = enabled && route.startsWith('page?') && Boolean(persistentCatalogKey(listingKey(route, false)));
  const query = route.startsWith('page?') ? new URLSearchParams(route.slice(5)) : null;
  const firstPage = route === 'home' || query?.get('page') === '1';
  const department = query?.get('department') || seedField;
  // Never carry hidden/admin cards into a public view or another department.
  const scope = `${includeHiddenForAdmin ? 'admin' : 'public'}:${department}`;
  const initial = page?.hydrating && !includeHiddenForAdmin && seed?.requestKey === route ? seed : null;
  const [state, setState] = useState(() => ({ route: cacheKey, request: cacheKey, scope, data: initial || cachedResource(cacheKey, true), error: null, pending: !(initial || cachedResource(cacheKey, true)) }));
  const [clock, setClock] = useState(0);
  const first = useRef(true);
  const retryAction = useRef(null);
  const current = state.route === cacheKey ? state.data : cachedResource(cacheKey, true);
  const error = state.request === cacheKey ? state.error : null;
  const staffPage = includeHiddenForAdmin && route.startsWith('page?');
  const preview = enabled && !current && !error
    ? (firstPage && listingPreview(cacheKey)) || (retainedFirstPage || staffPage ? cachedResource(cacheKey) : null)
    : null;
  // Public cards may remain while the same route gains staff access. Never
  // carry hidden cards back into a public scope or another department.
  const promotingPublic = Boolean(state.data) && includeHiddenForAdmin && state.scope === `public:${department}` && state.route === listingKey(route, false);
  const previousData = current || preview || (state.scope === scope || promotingPublic ? state.data : null);
  const activeProductRefresh = !preview && state.route === cacheKey && state.pending && state.productRefresh;
  const dirty = !error && changedListingCards(previousData, activeProductRefresh);
  const rechecking = current && (state.pending || error) && cachedResource(cacheKey, true) !== current;
  const data = useMemo(() => {
    if (!previousData) return null;
    const checking = Boolean(preview || rechecking);
    const items = previousData.items.map(item => {
      const product = page?.hydrating ? item : currentCatalogPrice(item);
      const stale = staleCatalog(previousData) || (checking && (!dirty || dirty.has(item) ||
        Date.parse(item.saleValidUntil) <= Date.now() || Date.parse(item.nextSaleStartsAt) <= Date.now()));
      return stale ? { ...product, _catalogStale: true } : product;
    });
    return { ...previousData, items };
  }, [previousData, clock, page?.hydrating, preview, rechecking, dirty]);
  const displayingPrevious = !current && !preview && Boolean(data) && !promotingPublic;
  const previousRoute = state.route.replace(/^(?:admin|listing):/, '');
  const changingPage = displayingPrevious && route.startsWith('page?') && previousRoute.startsWith('page?')
    && new URLSearchParams(route.slice(5)).get('page') !== new URLSearchParams(previousRoute.slice(5)).get('page');
  const busy = enabled && !error && (state.request !== cacheKey || state.pending || !current);
  const needsPublicPreview = enabled && staffPage
    && state.request === cacheKey && state.pending && !current && !preview && !promotingPublic && !error;
  useEffect(() => {
    if (!needsPublicPreview) return undefined;
    const publicKey = listingKey(route, false);
    const showPublic = value => setState(previous => {
      if (previous.request !== cacheKey || !previous.pending) return previous;
      return { ...previous, route: publicKey, scope: `public:${department}`, data: value };
    });
    const saved = cachedResource(publicKey, true);
    if (saved?.items?.length) { showPublic(saved); return undefined; }
    // Public cards can paint while the authenticated page (including hidden models) is in flight.
    const controller = new AbortController();
    const showRetained = value => {
      if (!controller.signal.aborted && value?.items?.length) showPublic({ ...value, _catalogStale: true });
    };
    const retained = cachedResource(publicKey) || listingPreview(publicKey);
    if (retained?.items?.length) showRetained(retained);
    else if (firstPage && previewAllowed.current) void restoreCatalogResource(publicKey).then(showRetained);
    const timer = window.setTimeout(() => {
      requestListing(route, false, controller.signal).then(value => {
        if (!controller.signal.aborted && value?.items?.length) showPublic(value);
      }).catch(() => {});
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [needsPublicPreview, route, cacheKey, department, firstPage]);
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    const stored = cachedResource(cacheKey, true) || (first.current && initial);
    first.current = false;
    const showResult = value => {
      if (firstPage) rememberListingPreview(cacheKey, value);
      setState({ route: cacheKey, request: cacheKey, scope, data: value, error: null, pending: false });
    };
    if (stored) {
      if (stored === initial && !cachedResource(cacheKey)) rememberResource(cacheKey, stored);
      showResult(stored);
    }
    let sequence = 0;
    let known = stored || cachedResource(cacheKey) || (firstPage ? listingPreview(cacheKey) : null);
    let requestController;
    let homeRetryTimer;
    let retriedHome = false;
    let pendingReady;
    const matchesRevision = (value, revision) => Boolean(revision && value?.catalogRevision === revision &&
      !staleCatalog(value) && value?._catalogCache?.freshUntil > Date.now());
    const load = async (force = false, restore = false, productRefresh = false) => {
      if (controller.signal.aborted) return;
      window.clearTimeout(homeRetryTimer);
      requestController?.abort();
      pendingReady = undefined;
      requestController = new AbortController();
      const signal = requestController.signal;
      const requestSequence = ++sequence;
      const active = () => !signal.aborted && requestSequence === sequence;
      setState(previous => ({ ...previous, request: cacheKey, pending: true, error: null,
        productRefresh: productRefresh && !previous.error && (!previous.pending || previous.productRefresh) }));
      let confirmed;
      const finishForeground = beginCatalogForeground();
      try {
        if (restore && !includeHiddenForAdmin && !known && !catalogRequestPending(cacheKey)) {
          known = await restoreCatalogResource(cacheKey);
          if (!active()) return;
          if (firstPage && known?.items.length) {
            setState({ route: cacheKey, request: cacheKey, scope, data: known, error: null, pending: true });
          }
        }
        const joinInitialRead = restore && catalogRequestPending(cacheKey);
        // Navigation checks the server's version. Only an explicit refresh or change
        // needs to bypass the server's cache as well as the browser's copy.
        const revalidate = restore && !includeHiddenForAdmin && route.startsWith('page?');
        const result = await requestListing(route, includeHiddenForAdmin, signal, {
          force: force && !joinInitialRead && !revalidate, revalidate, previous: known,
        });
        if (!active()) return;
        retriedHome = false;
        confirmed = result;
        known = result;
        showResult(result);
      } catch (failure) {
        if (!active() || failure.name === 'AbortError') return;
        if ([401, 403, 404, 410].includes(failure.status)) {
          setState({ route: cacheKey, request: cacheKey, scope, data: null, error: failure, pending: false });
          return;
        }
        const fallback = !includeHiddenForAdmin && catalogFallback(cacheKey, failure, known);
        setState(previous => fallback
          ? { route: cacheKey, request: cacheKey, scope, data: fallback, error: null, pending: false }
          : { ...previous, request: cacheKey, data: !includeHiddenForAdmin && previous.data?._catalogCache ? null : previous.data, error: failure, pending: false });
        if (route === 'home' && !retriedHome && (!failure.status || failure.status >= 500)) {
          retriedHome = true;
          homeRetryTimer = window.setTimeout(() => {
            if (document.visibilityState === 'visible') void load();
          }, 5_000);
        }
      } finally {
        finishForeground();
        if (active()) {
          requestController = undefined;
          const ready = pendingReady;
          pendingReady = undefined;
          if (ready && !matchesRevision(confirmed, ready.revision)) void load(true);
        }
      }
    };
    if (!includeHiddenForAdmin && !initial) void load(true, true);
    else if (!cachedResource(cacheKey, true)) void load(false, true);
    let refreshOnReturn = false;
    const refresh = event => {
      if (document.hidden && ['listings', 'staff-listings'].includes(event.detail?.scope)) {
        if (!(includeHiddenForAdmin && event.detail?.ready) && catalogAffected(cacheKey, known, event.detail)) refreshOnReturn = true;
        return;
      }
      if (event.detail?.ready) {
        if (includeHiddenForAdmin) return;
        if (requestController) pendingReady = event.detail;
        else if (!matchesRevision(known, event.detail.revision)) void load(true);
        return;
      }
      if (event.detail?.recheck) {
        if (!includeHiddenForAdmin && !catalogRequestPending(cacheKey)) void load(true);
        return;
      }
      if (!catalogAffected(cacheKey, known, event.detail)) return;
      const keepCards = route.startsWith('page?') && (event.detail?.scope === 'listings' ||
        event.detail?.scope === 'staff-listings' || event.detail?.productId || event.detail?.id || event.detail?.slug);
      if (!keepCards) known = null;
      if (!keepCards && firstPage && previewAllowed.current) {
        setState({ route: cacheKey, request: cacheKey, scope, data: listingPreview(cacheKey), error: null, pending: true });
      }
      const { productKeys, productId, id, slug } = event.detail || {};
      void load(true, false, Boolean(productKeys?.length || productId || id || slug));
    };
    const onFocus = () => {
      if (document.visibilityState !== 'visible') return;
      if (refreshOnReturn) {
        refreshOnReturn = false;
        void load(true, true);
      } else if (!requestController && !cachedResource(cacheKey, true)) {
        void load(!includeHiddenForAdmin && !route.startsWith('page?'));
      }
    };
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onFocus);
    window.addEventListener(catalogInvalidationEvent, refresh);
    const retry = () => { invalidateCatalogResource(cacheKey); void load(true); };
    retryAction.current = retry;
    const unsubscribe = staffLive ? subscribeStaffCatalogRealtime(event => {
      if (!event.data?.listingsViaDatabase && ['product.updated', 'catalog.variant-groups.updated', 'catalog.taxonomy.updated'].includes(event.event)) {
        const { productId, slug } = event.data || {};
        handleCatalogInvalidation({ scope: 'staff-listings', productId, slug }, false);
      }
    }) : !includeHiddenForAdmin ? subscribePublicCatalogRealtime(() => {}) : null;
    return () => {
      controller.abort();
      requestController?.abort();
      window.clearTimeout(homeRetryTimer);
      unsubscribe?.();
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onFocus);
      window.removeEventListener(catalogInvalidationEvent, refresh);
      if (retryAction.current === retry) retryAction.current = null;
    };
  }, [route, cacheKey, scope, enabled, includeHiddenForAdmin, staffLive, firstPage]);
  useEffect(() => {
    if (!enabled || !current || state.route !== cacheKey || state.pending || staleCatalog(current) ||
        !route.startsWith('page?') || !backgroundCatalogAllowed() || typeof IntersectionObserver === 'undefined' ||
        current.page >= Math.ceil(current.total / current.perPage)) return undefined;
    const target = document.querySelector('[data-catalog-page-end]');
    if (!target) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      void (async () => {
        await waitForCatalogPriority(signal);
        if (signal.aborted || !backgroundCatalogAllowed()) return;
        const params = new URLSearchParams(route.slice(5));
        params.set('page', String(current.page + 1));
        const nextPage = await requestListing(`page?${params}`, includeHiddenForAdmin, signal);
        if (!signal.aborted && !staleCatalog(nextPage)) {
          await preloadCatalogImages(nextPage.items.slice(0, 10), signal);
        }
      })().catch(() => {}); // Optional work must yield to navigation.
    }, { rootMargin: '0px 0px 650px 0px' });
    observer.observe(target);
    return () => { controller.abort(); observer.disconnect(); };
  }, [route, cacheKey, current, state.route, state.pending, enabled, includeHiddenForAdmin]);
  useEffect(() => {
    if (!enabled || !current) return undefined;
    const now = Date.now();
    const expiries = current.items.flatMap(item => [item.saleValidUntil, item.nextSaleStartsAt])
      .map(Date.parse).filter(time => time > now);
    if (staleCatalog(current)) expiries.push(current._catalogCache.staleUntil);
    if (!expiries.length) return undefined;
    const timer = window.setTimeout(() => {
      setClock(value => value + 1);
      if (staleCatalog(current) && current._catalogCache.staleUntil <= Date.now()) {
        setState(previous => previous.data === current ? { ...previous, data: null, error: new Error('Provera cene i dostupnosti') } : previous);
      } else if (document.visibilityState === 'visible') retryAction.current?.();
    }, Math.max(0, Math.min(Math.min(...expiries) - now + 30, 2_147_483_647)));
    return () => window.clearTimeout(timer);
  }, [enabled, current, clock]);
  const retry = () => retryAction.current?.();
  return { data, retry, displayingPrevious, changingPage, loading: enabled && !data && !error, updating: Boolean(data) && busy, error };
}
