import { useCallback, useEffect, useState } from 'react';
import { catalogApi, subscribePublicCatalogRealtime, subscribeStaffCatalogRealtime } from '../services/dajaPlatform.js';
import { urlSlug } from '../utils/catalogUrls.js';
import { apiRequest, onStaffAccessTokenChange } from '../services/apiClient.js';
import { useStorefront } from '../localization/StorefrontContext.jsx';
import { useConsent } from '../context/ConsentContext.jsx';
import { useStaffCatalogScope } from './useAuth.js';

const cache = new Map();
const requests = new Map();
const invalidationListeners = new Set();
let generation = 0;
let phraseCatalog = null;
function invalidate() { generation += 1; phraseCatalog = null; cache.clear(); invalidationListeners.forEach(notify => notify()); }
onStaffAccessTokenChange(invalidate);

function cached(key) {
  const entry = cache.get(key);
  return entry?.expires > Date.now() ? entry.data : null;
}
function remember(key, data) {
  const cards = [...data.items, ...(data.similar || []).map(item => item.product), ...(data.recommendations || [])];
  const saleExpiry = Math.min(...cards.flatMap(item => [item.saleValidUntil, item.nextSaleStartsAt]).map(Date.parse).filter(Number.isFinite));
  const serverExpiry = Number.isFinite(data.cacheUntil) ? data.cacheUntil : Infinity;
  cache.delete(key);
  cache.set(key, { data, expires: Math.min(Date.now() + 8000, saleExpiry, serverExpiry) });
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
  return [...new Set(matches.map(({ label }) => label))].slice(0, 3);
}

export default function useCatalogSearch({ q = '', mode = 'suggestions', department, preferDepartment, sort = 'relevance', cursor, page, ranges, facets = '', stock = false, min, max, immediate = false, enabled = true, literal = false }) {
  const { hasDecision } = useConsent();
  const { language } = useStorefront();
  const staffScope = useStaffCatalogScope();
  const [state, setState] = useState({ data: null, loading: false, error: null });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(invalidate, []);
  const effectiveQuery = q.trim().slice(0, 120);
  const previewPhrases = usePhrasePreview(enabled && mode === 'suggestions' && !staffScope && !department && !facets && !stock && min == null && max == null, effectiveQuery, attempt, preferDepartment || 'satovi', language);
  const active = enabled && effectiveQuery.length >= 2;
  const watchCatalog = active || (enabled && mode === 'suggestions');
  const context = JSON.stringify([mode, language, department, preferDepartment, sort, cursor, page, ranges, facets, stock, min, max, literal, staffScope]);
  const key = JSON.stringify([effectiveQuery.toLowerCase(), context]);
  const assistKey = `${key}:assist`;
  useEffect(() => {
    if (!active) { setState({ data: null, loading: false, error: null }); return undefined; }
    const suggestions = mode === 'suggestions';
    const stored = cached(assistKey) || cached(key);
    const revision = generation;
    const queryState = { key, context, revision };
    const params = { q: effectiveQuery, mode, language, compact: suggestions ? 'yes' : undefined, department, preferDepartment, sort, cursor, page, ranges,
      facets: facets || undefined, stock: stock ? 'yes' : undefined, min, max, literal: literal ? 'yes' : 'no' };
    let cancelled = false;
    let request;
    let timer;
    const started = performance.now();
    const live = () => !cancelled && revision === generation;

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
      const current = acquire(assisted ? assistKey : key, { ...params, phase }, Boolean(staffScope));
      request = current;
      try {
        publish(await current.promise);
      } catch (error) {
        if (live() && error.name !== 'AbortError') setState({ ...queryState, data: null, loading: false, error });
      } finally {
        if (request === current) { current.release(); request = undefined; }
      }
    }

    if (stored) publish(stored);
    else {
      setState({ ...queryState, data: null, loading: true, error: null });
      timer = window.setTimeout(() => fetchPhase(suggestions ? 'instant' : undefined), suggestions && !immediate ? 60 : 0);
    }
    return () => { cancelled = true; window.clearTimeout(timer); request?.release(); request = undefined; };
  }, [active, key, assistKey, context, effectiveQuery, immediate, mode, language, department, preferDepartment, sort, cursor, page, ranges, facets, stock, min, max, literal, staffScope, attempt]);
  useEffect(() => {
    if (!watchCatalog) return undefined;
    const notify = () => setAttempt(value => value + 1);
    invalidationListeners.add(notify);
    const onFocus = () => { if (document.visibilityState === 'visible' && !cached(assistKey) && !cached(key)) setAttempt(value => value + 1); };
    const refresh = invalidate;
    const events = ['daja:products-changed', 'daja:filters-changed', 'daja:variant-groups-changed'];
    events.forEach(event => window.addEventListener(event, refresh));
    window.addEventListener('focus', onFocus);
    const subscribe = staffScope ? subscribeStaffCatalogRealtime : subscribePublicCatalogRealtime;
    const unsubscribe = hasDecision ? subscribe(event => {
      if (['product.updated', 'catalog.variant-groups.updated'].includes(event.event)) refresh();
    }) : null;
    return () => {
      invalidationListeners.delete(notify);
      events.forEach(event => window.removeEventListener(event, refresh));
      window.removeEventListener('focus', onFocus);
      unsubscribe?.();
    };
  }, [watchCatalog, key, assistKey, hasDecision, staffScope]);
  const current = active && state.key === key && state.revision === generation;
  const stored = active && !(current && state.error) ? cached(assistKey) || cached(key) : null;
  return { previewPhrases, data: stored || (current ? state.data : null),
    loading: active && !stored && (!current || state.loading), error: current ? state.error : null, retry };
}
