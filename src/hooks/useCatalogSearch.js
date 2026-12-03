import { useCallback, useEffect, useMemo, useState } from 'react';
import { catalogApi, subscribePublicCatalogRealtime, subscribeStaffCatalogRealtime } from '../services/dajaPlatform.js';
import { catalogInvalidationEvent } from '../services/catalogResourceCache.js';
import { urlSlug } from '../utils/catalogUrls.js';
import { SEARCH_INPUT_DELAY_MS } from '../utils/searchContext.js';
import { apiRequest, onStaffAccessTokenChange } from '../services/apiClient.js';
import { useStorefront } from '../localization/StorefrontContext.jsx';
import { useConsent } from '../context/ConsentContext.jsx';
import { useStaffCatalogScope } from './useAuth.js';

const suggestionsCache = new Map();
const pagesCache = new Map();
const PAGE_FRESH_MS = 2 * 60_000;
const PAGE_RETAIN_MS = 5 * 60_000;
const requests = new Map();
const invalidationListeners = new Set();
let generation = 0;
let accessGeneration = 0;
let phraseCatalog = null;
function invalidate() {
  generation += 1;
  phraseCatalog = null;
  suggestionsCache.clear();
  pagesCache.clear();
  invalidationListeners.forEach(notify => notify());
}
function searchRevision(staffScope) {
  return staffScope ? `${generation}:${accessGeneration}` : generation;
}
onStaffAccessTokenChange(() => {
  accessGeneration++;
  for (const cache of [pagesCache, suggestionsCache]) {
    for (const [key, entry] of cache) if (entry.scope) cache.delete(key);
  }
  invalidationListeners.forEach(notify => notify('staff'));
});
let lastListingRevision;
if (typeof window !== 'undefined') window.addEventListener(catalogInvalidationEvent, ({ detail }) => {
  if (detail?.ready || detail?.recheck) {
    // Joining the socket room is not a product update. A changed revision on
    // reconnect, however, means we may have missed changes while offline.
    const changed = detail.revision && lastListingRevision && detail.revision !== lastListingRevision;
    if (detail.revision) lastListingRevision = detail.revision;
    if (!changed) {
      invalidationListeners.forEach(notify => notify('recheck'));
      return;
    }
  }
  invalidate();
});

function cached(cache, key, fresh = false) {
  const entry = cache.get(key);
  return entry && Date.now() < (fresh ? entry.freshUntil : entry.expires) ? entry.data : null;
}

export function cachedSearchLayoutCard(slug, variant, staffScope) {
  const matches = item => item?.slug === slug && (!variant || item.variantId === variant);
  for (const cache of [suggestionsCache, pagesCache]) {
    for (const [key, entry] of [...cache].reverse()) {
      if (entry.scope && entry.scope !== staffScope) continue;
      const data = cached(cache, key);
      const card = data?.items?.find(matches) || data?.recommendations?.find(matches)
        || data?.similar?.find(item => matches(item.product))?.product;
      if (card) return card;
    }
  }
  return null;
}

function requestKey(params, staffScope) {
  return JSON.stringify([{ ...params, q: params.q.toLowerCase() }, staffScope]);
}

function remember(cache, key, data, scope, order) {
  if (scope && data.staffUnavailable) {
    for (const store of [pagesCache, suggestionsCache]) {
      for (const [id, entry] of store) if (entry.scope === scope) store.delete(id);
    }
    return;
  }
  const cards = [...data.items, ...(data.similar || []).map(item => item.product), ...(data.recommendations || [])];
  const saleExpiry = Math.min(...cards.flatMap(item => [item.saleValidUntil, item.nextSaleStartsAt]).map(Date.parse).filter(Number.isFinite));
  const now = Date.now();
  const page = cache === pagesCache;
  const serverExpiry = Number.isFinite(data.cacheUntil) ? data.cacheUntil : Infinity;
  const expires = Math.min(now + (page ? PAGE_RETAIN_MS : 8000), saleExpiry, serverExpiry);
  if (page && data.revision) {
    // A later page can reveal a catalog update before a realtime event arrives.
    const outdated = [...cache].filter(([, other]) => other.scope === scope && other.data.revision !== data.revision);
    if (outdated.some(([, other]) => other.order > order)) return;
    for (const [otherKey] of outdated) cache.delete(otherKey);
  }
  cache.delete(key);
  if (expires <= now) return;
  cache.set(key, { data, scope, order, expires, saleExpiry, freshUntil: page ? Math.min(expires, now + PAGE_FRESH_MS) : expires });
  while (cache.size > (page ? 16 : 64)) cache.delete(cache.keys().next().value);
}
let requestOrder = 0;
// Share identical requests across the header and results page. Abort only when
// the last consumer leaves, including React's immediate effect remount.
function acquire(key, params, staffScope) {
  const revision = searchRevision(staffScope);
  const flightKey = `${revision}:${key}`;
  let entry = requests.get(flightKey);
  if (!entry) {
    const controller = new AbortController();
    const order = ++requestOrder;
    const cache = params.mode === 'results' ? pagesCache : suggestionsCache;
    entry = { controller, users: 0, cancel: null };
    entry.promise = catalogApi.search(params, { signal: controller.signal, staff: Boolean(staffScope) }).then(data => {
      if (!controller.signal.aborted && searchRevision(staffScope) === revision) remember(cache, key, data, staffScope, order);
      return data;
    }).finally(() => { if (requests.get(flightKey) === entry) requests.delete(flightKey); });
    requests.set(flightKey, entry);
  }
  window.clearTimeout(entry.cancel);
  entry.users += 1;
  return { promise: entry.promise, release() {
    entry.users -= 1;
    if (!entry.users) entry.cancel = window.setTimeout(() => {
      if (!entry.users) {
        entry.controller.abort();
        if (requests.get(flightKey) === entry) requests.delete(flightKey);
      }
    }, 0);
  } };
}

function usePhrasePreview(enabled, query, attempt, preferred, language) {
  const [catalog, setCatalog] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    if (phraseCatalog?.cacheUntil > Date.now()) {
      setCatalog(phraseCatalog);
      return;
    }
    const revision = generation;
    const controller = new AbortController();
    void apiRequest('/public/catalog/search-phrases', { auth: false, signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted || revision !== generation || !Array.isArray(result?.phrases)) return;
        phraseCatalog = { ...result, revision };
        setCatalog(phraseCatalog);
      }).catch(() => {});
    return () => controller.abort();
  }, [enabled, attempt]);
  if (!enabled || !catalog || catalog.revision !== generation || catalog.cacheUntil <= Date.now() || query.length < 2) return [];
  const prefix = urlSlug(query).replace(/-/g, ' ').replace(/^(?:(?:trazim|zelim|treba mi|molim vas|i am looking for|i want|looking for)\s+)+/, '')
    .replace(/\bsat(?=\s)/g, 'satovi');
  if (prefix.length < 2) return [];
  const amount = /\b(?:do|od|under|over|below|above)\s+(\d{3,})$/.exec(prefix)?.[1];
  const matches = catalog.phrases.filter(phrase => (!amount || phrase.key.split(' ').includes(amount)) && (!phrase.language || phrase.language === language) &&
    phrase.key !== prefix && (' ' + phrase.key).includes(' ' + prefix));
  matches.sort((a, b) => Number(b.department === preferred) - Number(a.department === preferred) ||
    Number(b.key.startsWith(prefix)) - Number(a.key.startsWith(prefix)));
  const phrases = [];
  for (const phrase of matches) {
    if (!phrases.some(item => item.label === phrase.label)) phrases.push(phrase);
    if (phrases.length === 3) break;
  }
  return phrases;
}

export default function useCatalogSearch({ q = '', mode = 'suggestions', department, preferDepartment, sort = 'relevance', cursor, page, ranges, facets = '', stock = false, min, max, enabled = true, literal = false }) {
  const { hasDecision } = useConsent();
  const { language } = useStorefront();
  const staffScope = useStaffCatalogScope();
  const [state, setState] = useState({ data: null, loading: false, error: null });
  const [attempt, setAttempt] = useState(0);
  const effectiveQuery = q.trim().slice(0, 120);
  const suggestions = mode === 'suggestions';
  const cache = suggestions ? suggestionsCache : pagesCache;
  const params = useMemo(() => ({
    q: effectiveQuery, mode, language, compact: suggestions ? 'yes' : undefined, department, preferDepartment, sort, cursor, page, ranges,
    facets: facets || undefined, stock: stock ? 'yes' : undefined, min, max, literal: literal ? 'yes' : 'no',
  }), [effectiveQuery, mode, language, suggestions, department, preferDepartment, sort, cursor, page, ranges, facets, stock, min, max, literal]);
  const key = requestKey(params, staffScope);
  // A closed panel cancels its typing timer, but an already sent request can fill the cache.
  const [pendingSuggestion, setPendingSuggestion] = useState(null);
  const active = effectiveQuery.length >= 2 && (enabled || (suggestions && pendingSuggestion === key));
  const watchCatalog = active && !suggestions;
  const previewPhrases = usePhrasePreview((enabled || active) && suggestions && !staffScope && !department && !facets && !stock && min == null && max == null, effectiveQuery, attempt, preferDepartment || 'satovi', language);
  const visibilityRevision = suggestions && staffScope ? accessGeneration : 0;
  const assistKey = key + ':assist';
  const retry = useCallback(() => {
    cache.delete(key);
    cache.delete(assistKey);
    setAttempt(value => value + 1);
  }, [cache, key, assistKey]);

  const preparePage = useCallback((number, signal) => {
    if (!active || suggestions || signal.aborted) return;
    const target = { ...params, page: number, cursor: undefined };
    const targetKey = requestKey(target, staffScope);
    if (cached(pagesCache, targetKey, true)) return;
    const request = acquire(targetKey, target, staffScope);
    signal.addEventListener('abort', request.release, { once: true });
    void request.promise.catch(() => {}).finally(() => {
      signal.removeEventListener('abort', request.release);
      if (!signal.aborted) request.release();
    });
  }, [active, suggestions, params, staffScope]);

  useEffect(() => {
    if (!active) { setState({ data: null, loading: false, error: null }); return undefined; }
    const stored = cached(cache, assistKey, true) || cached(cache, key, true);
    const revision = suggestions ? visibilityRevision : searchRevision(staffScope);
    const queryState = { key, revision };
    let cancelled = false;
    let request;
    let refreshPending = false;
    let timer;
    const started = performance.now();
    const live = () => !cancelled && (suggestions ? !staffScope || revision === accessGeneration : revision === searchRevision(staffScope));

    function refresh(reason) {
      if (reason === 'staff' && !staffScope) return;
      if (reason === 'recheck' && (request || cached(cache, key, true))) return;
      if (request) refreshPending = true;
      else setAttempt(value => value + 1);
    }
    const onFocus = () => {
      if (document.visibilityState === 'visible') refresh('recheck');
    };

    function publish(data) {
      if (!live()) return;
      setState({ ...queryState, data, loading: false, error: null });
      if (suggestions && data.needsAssistance) {
        timer = window.setTimeout(() => fetchPhase('assist'), Math.max(0, 300 - (performance.now() - started)));
      }
    }

    async function fetchPhase(phase) {
      if (!live()) return;
      const assisted = phase === 'assist';
      const current = acquire(assisted ? assistKey : key, { ...params, phase }, staffScope);
      request = current;
      if (suggestions) setPendingSuggestion(key);
      try {
        publish(await current.promise);
      } catch (error) {
        if (live() && error.name !== 'AbortError') {
          if (error.status >= 400 && error.status < 500 && error.status !== 429 && error.status !== 408) cache.delete(key);
          setState({ ...queryState, data: null, loading: false, error });
        }
      } finally {
        if (request === current) {
          current.release();
          request = undefined;
          if (suggestions) setPendingSuggestion(null);
          if (refreshPending && !cancelled) setAttempt(value => value + 1);
        }
      }
    }

    if (stored) { publish(stored); if (!staffScope && !suggestions) void fetchPhase(); }
    else {
      setState(previous => ({ ...queryState, data: !suggestions && previous.key === key && previous.revision === revision
        ? previous.data : null, loading: true, error: null }));
      if (suggestions) timer = window.setTimeout(() => fetchPhase('instant'), SEARCH_INPUT_DELAY_MS);
      else void fetchPhase();
    }
    if (!suggestions) {
      invalidationListeners.add(refresh);
      window.addEventListener('focus', onFocus);
    }
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (suggestions && request) setPendingSuggestion(null);
      request?.release();
      request = undefined;
      invalidationListeners.delete(refresh);
      window.removeEventListener('focus', onFocus);
    };
  }, [active, key, assistKey, cache, suggestions, params, staffScope, attempt, visibilityRevision, q]);

  useEffect(() => {
    if (!watchCatalog || (staffScope && !hasDecision)) return undefined;
    if (staffScope) return subscribeStaffCatalogRealtime(onRealtimeChange);
    return subscribePublicCatalogRealtime(event => onPublicChange(event));
  }, [watchCatalog, hasDecision, staffScope]);

  const current = active && state.key === key && state.revision === (suggestions ? visibilityRevision : searchRevision(staffScope));
  const stored = active && (cached(cache, assistKey) || cached(cache, key));
  const pageEntry = !suggestions && active ? cache.get(key) : null;
  useEffect(() => {
    if (!pageEntry) return undefined;
    // A pending index update can have a lifetime of just 250 ms. Do not
    // poll at that rate. Scheduled price changes still refresh at their boundary.
    const now = Date.now();
    const refreshAt = Math.min(pageEntry.saleExpiry, Math.max(now + 30_000, pageEntry.expires));
    const timer = window.setTimeout(() => {
      if (document.visibilityState === 'visible') setAttempt(value => value + 1);
    }, Math.max(0, Math.ceil(refreshAt - now) + 1));
    return () => window.clearTimeout(timer);
  }, [key, pageEntry]);
  const data = (suggestions && current && state.data) || stored || (current ? state.data : null);
  return { previewPhrases, data, preparePage,
    loading: active && !stored && (!current || state.loading), error: current && !stored ? state.error : null, retry };
}

// The catalog service already broadcasts identified public updates, including
// between tabs. Subscribe once per event object through its shared socket.
const handledEvents = new WeakSet();
function onRealtimeChange(event) {
  if (!event || handledEvents.has(event) || !['product.updated', 'catalog.variant-groups.updated', 'catalog.taxonomy.updated'].includes(event.event)) return;
  handledEvents.add(event);
  invalidate();
}
function onPublicChange(event) {
  if (!event.catalogCacheInvalidated && event.event !== 'catalog.variant-groups.updated') onRealtimeChange(event);
}
