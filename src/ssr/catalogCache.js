import { catalogLandings } from '../data/catalogLandings.js';
import { stripLanguagePrefix } from '../localization/paths.js';

let activeRevalidations = 0;
const metaHeader = 'X-Daja-Catalog-Cache';
export const isMarketingParameter = name => name.startsWith('utm_') || name === 'gclid' || name === 'fbclid';
const publicRoot = '/public/catalog/';
// Keep listing bytes for conditional validation. Availability during an outage
// is still bounded by the origin's much shorter staleUntil.
const listingRetentionSeconds = 3600;
const defaultPaths = new Set(['', '/catalog', '/muski-satovi', '/zenski-satovi', '/naocare', '/baterije', '/daljinski']);
const publicListingPaths = new Set([...defaultPaths, ...catalogLandings.map(({ path }) => path)]);
const bypass = request => request.headers.get('X-Daja-Catalog-Refresh') === '1' || /(?:^|,)\s*(?:no-cache|no-store)\s*(?:,|$)/i.test(request.headers.get('Cache-Control') || '');

export function edgeCatalogRoute(route) {
  if (!route.startsWith(publicRoot)) return null;
  const path = route.slice(publicRoot.length);
  if (/^(?:home|hero-slides|collections|brands|categories|products\/[a-z0-9][a-z0-9_-]{0,180}(?:\/variants)?)$/i.test(path))
    return route;
  if (!path.startsWith('page?')) return null;
  const query = new URLSearchParams(path.slice(5));
  const pathname = query.get('pathname') || '';
  const department = query.get('department');
  const brandListing = department === 'satovi' && /^\/brend\/[a-z0-9][a-z0-9-]{0,180}$/.test(pathname);
  const listingPath = defaultPaths.has(pathname) || (department === 'satovi' && publicListingPaths.has(pathname));
  if (query.get('page') !== '1' || !['', 'sort=newest'].includes(query.get('params') || '') ||
      !['satovi', 'naocare', 'baterije', 'daljinski'].includes(department) ||
      (!listingPath && !brandListing) ||
      [...query.keys()].some(key => !['department', 'pathname', 'page', 'params', 'configurationVersion'].includes(key) ||
        query.getAll(key).length > 1)) return null;
  // A conditional configuration response cannot stand in for a complete page.
  if (query.has('configurationVersion')) return null;
  query.sort();
  return `${publicRoot}page?${query}`;
}

function cacheKey(request, scope, name) {
  const key = new URL(request.url);
  key.pathname = `/__daja-cache/v2/${scope}/${encodeURIComponent(name)}`;
  key.search = '';
  return new Request(key);
}

function metadata(response) {
  try {
    const data = JSON.parse(response.headers.get(metaHeader));
    if (Number.isFinite(data?.generatedAt) && Number.isFinite(data.freshUntil) &&
        Number.isFinite(data.staleUntil) && data.staleUntil <= data.generatedAt + 300_000 &&
        data.freshUntil <= data.staleUntil && typeof data.etag === 'string') return data;
  } catch { /* Older backends and non-catalog responses have no shared lifetime. */ }
  return null;
}

function withTiming(response, state, timings) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  headers.append('Server-Timing', `edge_catalog;desc="${state}"`);
  if (timings) for (const [name, ms] of Object.entries(timings)) headers.append('Server-Timing', name + ';dur=' + ms.toFixed(1));
  return new Response(response.body, { status: response.status, headers });
}

export async function readEdgeCatalog(request, ctx, apiBase, route, originHeaders, timeout = 8000) {
  const normalized = edgeCatalogRoute(route);
  const fetchOrigin = (apiRoute, etag) => {
    const headers = new Headers(originHeaders);
    if (etag) headers.set('If-None-Match', etag);
    if (bypass(request)) headers.set('X-Daja-Catalog-Refresh', '1');
    return fetch(`${apiBase}${apiRoute}`, { headers, redirect: 'manual', signal: AbortSignal.timeout(timeout), cache: 'no-store' });
  };
  if (!normalized || !ctx || typeof caches === 'undefined') return fetchOrigin(route);
  const force = bypass(request);
  const cache = caches.default;
  const key = cacheKey(request, 'data', apiBase + normalized);
  const timings = {};
  const lookupStarted = performance.now();
  const retained = force ? null : await cache.match(key).catch(() => undefined);
  timings.edge_lookup = performance.now() - lookupStarted;
  const previous = retained ? metadata(retained) : null;
  // Always validate the durable origin representation before serving cached bytes.

  // Every visitor validates after arrival. Joining an earlier origin request can
  // serve its old price after a write has already committed on another replica.
  if (activeRevalidations >= 64) return fetchOrigin(normalized);
  async function validate() {
    const cachedForRevalidation = retained?.clone();
    const originStarted = performance.now();
    let response;
    try { response = await fetchOrigin(normalized, previous?.etag); }
    finally { timings.edge_origin = performance.now() - originStarted; }
    const bodyStarted = performance.now();
    const refreshed = response.status === 304 && retained ? metadata(response) : null;
    if (response.status === 304 && !refreshed) throw new Error('Catalog validation was incomplete');
    const source = refreshed ? cachedForRevalidation : response;
    const headers = new Headers(source.headers);
    headers.delete('Content-Encoding');
    headers.delete('Content-Length');
    let body;
    if (refreshed) {
      const payload = await cachedForRevalidation.json();
      if (payload?.data?._catalogCache) payload.data._catalogCache = refreshed;
      body = new TextEncoder().encode(JSON.stringify(payload));
      headers.set(metaHeader, JSON.stringify(refreshed));
      headers.delete('X-Request-Id');
      if (response.headers.has('X-Request-Id')) headers.set('X-Request-Id', response.headers.get('X-Request-Id'));
      headers.set('Server-Timing', response.headers.get('Server-Timing') || 'catalog_cache;desc="confirmed"');
    } else {
      body = await source.arrayBuffer();
    }
    timings.edge_body = performance.now() - bodyStarted;
    const data = refreshed || metadata(response);
    if (source.status === 200 && data?.freshUntil > Date.now() && body.byteLength <= 512 * 1024 && !headers.has('Set-Cookie')) {
      const stored = new Headers(headers);
      stored.delete('Server-Timing');
      stored.delete('X-Request-Id');
      const retention = normalized.startsWith(publicRoot + 'page?') ? listingRetentionSeconds : Math.ceil((data.staleUntil - Date.now()) / 1000);
      stored.set('Cache-Control', `public,max-age=${retention}`);
      ctx.waitUntil(cache.put(key, new Response(body, { headers: stored })).catch(() => {}));
    } else if (source.status === 200 || source.status === 404 || source.status === 410 || (source.status >= 300 && source.status < 400)) {
      await cache.delete(key).catch(() => {});
    }
    return { body: body.byteLength ? body : null, status: source.status, headers, refreshed };
  }

  const allowsStale = /\/(?:home|products\/[^/]+)$/.test(normalized) || normalized.startsWith(publicRoot + 'page?');
  async function readStale(until, state) {
    const headers = new Headers(retained.headers);
    headers.delete('Content-Encoding');
    const body = await retained.json();
    const stripExpiredSale = product => {
      if (!product?.salePrice || !(Date.parse(product.saleValidUntil) <= Date.now())) return product;
      return { ...product, price: product.regularPrice ?? product.price, salePrice: null, saleValidUntil: null };
    };
    if (body?.data && typeof body.data === 'object') {
      const data = stripExpiredSale(body.data);
      body.data = { ...data, _catalogCache: { ...previous, staleUntil: until }, _catalogStale: true,
        ...(Array.isArray(data.items) ? { items: data.items.map(stripExpiredSale) } : {}) };
    }
    headers.delete('Content-Length');
    headers.delete('ETag');
    headers.delete('X-Request-Id');
    return withTiming(Response.json(body, { headers }), state, timings);
  }
  let result;
  activeRevalidations++;
  try {
    result = await validate();
  } catch (error) {
    if (!allowsStale || !(previous?.staleUntil > Date.now())) throw error;
  } finally {
    activeRevalidations--;
  }
  if ((!result || result.status >= 500) && allowsStale && previous?.staleUntil > Date.now()) {
    return readStale(previous.staleUntil, 'stale');
  }
  return withTiming(new Response(result.body, { status: result.status, headers: result.headers }),
    result.refreshed ? 'revalidated' : 'miss', timings);
}

export function publicHtmlKey(request, apiBase, release) {
  const url = new URL(request.url);
  if (request.method !== 'GET' || [...url.searchParams.keys()].some(name => !isMarketingParameter(name)) || request.headers.has('Authorization') ||
      /(?:^|;\s*)__Host-daja_[^=]+=/.test(request.headers.get('Cookie') || '') || bypass(request)) return null;
  const path = stripLanguagePrefix(url.pathname);
  if (path !== '/' && !publicListingPaths.has(path) &&
      !/^\/brend\/[a-z0-9][a-z0-9-]{0,180}$/.test(path) &&
      !/^\/product\/[a-z0-9][a-z0-9_-]{0,180}$/i.test(path)) return null;
  return cacheKey(request, 'html', release + ':' + apiBase + ':' + url.pathname);
}

export function storePublicHtml(ctx, key, html, response, deadline, listing) {
  const seconds = Math.floor((deadline - Date.now()) / 1000);
  if (!key || !Number.isFinite(seconds) || seconds < 1 || html.length > 512 * 1024) return;
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', `public,max-age=${listing ? listingRetentionSeconds : seconds}`);
  headers.set('X-Daja-Html-Fresh-Until', String(deadline));
  headers.delete('Server-Timing');
  ctx.waitUntil(caches.default.put(key, new Response(html, { headers })).catch(() => {}));
}
