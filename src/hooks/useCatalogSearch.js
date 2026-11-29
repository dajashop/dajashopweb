import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { catalogApi, subscribePublicCatalogRealtime, subscribeStaffCatalogRealtime } from '../services/dajaPlatform.js';
import { onStaffAccessTokenChange } from '../services/apiClient.js';
import { useStorefront } from '../localization/StorefrontContext.jsx';
import { useConsent } from '../context/ConsentContext.jsx';
import { useStaffCatalogScope } from './useAuth.js';

const cache = new Map();
const requests = new Map();
const invalidationListeners = new Set();
let generation = 0;
function invalidate() { generation += 1; cache.clear(); invalidationListeners.forEach(notify => notify()); }
onStaffAccessTokenChange(invalidate);

function cached(key) {
  const entry = cache.get(key);
  return entry?.expires > Date.now() ? entry.data : null;
}
function remember(key, data) {
  const cards = [...data.items, ...(data.similar || []).map(item => item.product), ...(data.recommendations || [])];
  const saleExpiry = Math.min(...cards.flatMap(item => [item.saleValidUntil,item.nextSaleStartsAt]).map(Date.parse).filter(Number.isFinite));
  const serverExpiry = Number.isFinite(data.cacheUntil) ? data.cacheUntil : Infinity;
  cache.delete(key);
  cache.set(key, { data, expires: Math.min(Date.now() + 4000, saleExpiry, serverExpiry) });
  while (cache.size > 64) cache.delete(cache.keys().next().value);
}
// Share identical requests across the header and results page. Abort only when
// the last consumer leaves, including React's immediate effect remount.
function acquire(key, params, staff) {
  const requestKey = `${generation}:${key}`;
  let entry = requests.get(requestKey);
  if (!entry) {
    const controller = new AbortController();
    const revision = generation;
    entry = { controller, users: 0, cancel: null };
    entry.promise = catalogApi.search(params, { signal: controller.signal, staff }).then(data => {
      if (!controller.signal.aborted && generation === revision) remember(key, data);
      return data;
    }).finally(() => { if (requests.get(requestKey) === entry) requests.delete(requestKey); });
    requests.set(requestKey, entry);
  }
  window.clearTimeout(entry.cancel);
  entry.users += 1;
  return { promise: entry.promise, release() {
    entry.users -= 1;
    if (!entry.users) entry.cancel = window.setTimeout(() => {
      if (!entry.users) {
        entry.controller.abort();
        if (requests.get(requestKey) === entry) requests.delete(requestKey);
      }
    }, 0);
  } };
}

export default function useCatalogSearch({ q = '', mode = 'suggestions', department, sort = 'relevance', cursor, facets = '', stock = false, min, max, immediate = false, enabled = true, literal = false }) {
  const {language} = useStorefront();
  const { hasDecision } = useConsent();
  const staffScope = useStaffCatalogScope();
  const [state, setState] = useState({ data: null, loading: false, error: null });
  const [attempt, setAttempt] = useState(0);
  const previousQuery = useRef('');
  const measurement = useRef(null);
  const retry = useCallback(invalidate, []);
  const effectiveQuery = q.trim().slice(0, 120);
  const active = enabled && effectiveQuery.length >= 2;
  const context = JSON.stringify([mode, department, sort, cursor, facets, stock, min, max, language, literal, staffScope]);
  const key = JSON.stringify([effectiveQuery.toLowerCase(), context]);
  useLayoutEffect(() => {
    measurement.current = active && mode === 'suggestions' ? {key,start:performance.now()} : null;
  }, [active,key,mode]);
  useEffect(() => {
    if (!active) { previousQuery.current = ''; setState({ data: null, loading: false, error: null }); return undefined; }
    const stored = cached(key);
    const previous = previousQuery.current;
    previousQuery.current = effectiveQuery;
    if (stored) { setState({ key, context, revision: generation, data: stored, loading: false, error: null }); return undefined; }
    const revision = generation;
    // Keep a stable set of cards while the next query is in flight.
    setState(current => ({ key, context, revision,
      data: (mode === 'suggestions' || current.key === key) && current.context === context && current.revision === revision ? current.data : null,
      loading: true, error: null }));
    let cancelled = false;
    let request;
    const delay = mode === 'suggestions' && !immediate && previous !== effectiveQuery && Math.abs(effectiveQuery.length - previous.length) <= 1 ? 60 : 0;
    const timer = window.setTimeout(async () => {
      request = acquire(key, { q: effectiveQuery, mode, department, sort, cursor, facets:facets || undefined, stock:stock ? 'yes' : undefined, min, max, compact:mode === 'suggestions' ? 'yes' : undefined, literal: literal ? 'yes' : 'no' }, Boolean(staffScope));
      try {
        const data = await request.promise;
        if (!cancelled && revision === generation) setState({ key, context, revision, data, loading: false, error: null });
      } catch (error) {
        if (!cancelled && error.name !== 'AbortError') setState({ key, context, revision, data: null, loading: false, error });
      }
    }, delay);
    return () => { cancelled = true; window.clearTimeout(timer); request?.release(); };
  }, [active, key, context, effectiveQuery, mode, department, sort, cursor, facets, stock, min, max, language, literal, staffScope, immediate, attempt]);
  useEffect(() => {
    if (!active) return undefined;
    const notify = () => setAttempt(value => value + 1);
    invalidationListeners.add(notify);
    const onFocus = () => { if (document.visibilityState === 'visible' && !cached(key)) setAttempt(value => value + 1); };
    const refresh = invalidate;
    const events = ['daja:products-changed', 'daja:filters-changed', 'daja:variant-groups-changed'];
    events.forEach(event => window.addEventListener(event, refresh));
    window.addEventListener('focus', onFocus);
    const subscribe = staffScope ? subscribeStaffCatalogRealtime : subscribePublicCatalogRealtime;
    const unsubscribe = hasDecision ? subscribe(event => {
      if (['product.updated', 'catalog.variant-groups.updated', 'catalog.taxonomy.updated', 'inventory.changed', 'price.changed', 'media.ready'].includes(event.event)) refresh();
    }) : null;
    return () => {
      invalidationListeners.delete(notify);
      events.forEach(event => window.removeEventListener(event, refresh));
      window.removeEventListener('focus', onFocus);
      unsubscribe?.();
    };
  }, [active, key, hasDecision, staffScope]);
  const current = active && state.key === key && state.revision === generation;
  const stored = active ? cached(key) : null;
  const retained = active && mode === 'suggestions' && state.context === context && state.revision === generation ? state.data : null;
  const readyData = stored || (current && !state.loading && !state.error ? state.data : null);
  useEffect(() => {
    const sample = measurement.current;
    if (!sample || sample.key !== key || !readyData || typeof performance.measure !== 'function') return;
    const frame = requestAnimationFrame(() => {
      if (measurement.current !== sample) return;
      measurement.current = null;
      // Anonymous, local performance entry; its name never contains the search string.
      const name = 'daja.search.suggestions';
      if (performance.getEntriesByName(name).length >= 100) performance.clearMeasures(name);
      performance.measure(name,{start:sample.start,end:performance.now()});
    });
    return () => cancelAnimationFrame(frame);
  }, [key,readyData]);
  useEffect(() => {
    if (!active || !readyData) return;
    const deadline = cache.get(key)?.expires;
    if (!Number.isFinite(deadline)) return;
    const timer = setTimeout(() => {
      if (document.visibilityState === 'visible') setAttempt(value=>value+1);
    }, Math.max(0,deadline-Date.now()+5));
    return () => clearTimeout(timer);
  },[active,key,readyData,attempt]);
  return { data: stored || (current ? state.data : retained),
    loading: active && !stored && (!current || state.loading), error: current ? state.error : null, retry };
}
