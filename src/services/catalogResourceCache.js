import { invalidateCatalogDisk, persistentCatalogKey, readCatalogDisk, writeCatalogDisk } from './catalogDiskCache.js';
import { brandUrl, filterUrlEntries } from '../utils/catalogUrls.js';
import { onStaffAccessTokenChange } from './apiClient.js';
import { isPreferenceStorageAllowed } from './consentStorage.js';

// Bounded, in-memory cache; public and staff resources use separate keys.
const entries = new Map();
const requests = new Map();
// Visited first pages are display-only. They never satisfy a fresh data request
// and are not written to IndexedDB with a longer lifetime.
const listingPreviews = new Map();
const listingChecks = new WeakMap();
let diskGeneration = 0;
const TTL = 60_000;
const RETAIN = 5 * 60_000;
const BRAND_PREVIEW_RETAIN = 15 * 60_000;
const updates = 'daja:catalog-cache-invalidated';
const recentListingBatches = new Set();

export function listingPreview(key) {
  return listingPreviews.has(key) && isPreferenceStorageAllowed() ? listingPreviews.get(key) : null;
}

export function rememberListingPreview(key, value) {
  if (!Array.isArray(value?.items) || staleCatalog(value) || !isPreferenceStorageAllowed()) return;
  listingPreviews.delete(key);
  listingPreviews.set(key, value);
  if (listingPreviews.size > 48) listingPreviews.delete(listingPreviews.keys().next().value);
}

export function staleCatalog(value) {
  return value?._catalogStale === true;
}
export function currentCatalogPrice(product) {
  if (!product?.salePrice || !(Date.parse(product.saleValidUntil) <= Date.now())) return product;
  return { ...product, price: product.regularPrice ?? product.price, salePrice: null, saleValidUntil: null };
}
export function cachedResource(key, fresh = false) {
  const entry = entries.get(key);
  if (!entry || Date.now() >= (fresh ? entry.freshUntil : entry.retainUntil)) return null;
  return entry.value;
}

export function changedListingCards(page, activeRefresh = false) {
  const check = listingChecks.get(page);
  return check && (activeRefresh || check.freshUntil > Date.now()) ? check.dirty : null;
}

function noteListingChange(page, matches) {
  const check = listingChecks.get(page);
  if (!check || check.dirty === null) return;
  // A broad change stays broad until the page is confirmed again.
  if (!matches) { check.dirty = null; return; }
  const dirty = new Set(check.dirty);
  for (const item of page.items) if (matches(item)) dirty.add(item);
  check.dirty = dirty;
}

// Listing cards can size a placeholder while product details are being fetched.
// They must never satisfy a detail request or enable a purchase.
export function cachedLayoutCard(slug, variant, includeAdmin) {
  for (const key of [...entries.keys()].reverse()) {
    if (!key.startsWith('listing:') && !key.startsWith('related:') && !(includeAdmin && key.startsWith('admin:'))) continue;
    const value = cachedResource(key);
    const items = Array.isArray(value) ? value : value?.items;
    const card = items?.find(item => item.slug === slug && (!variant || item.variantId === variant));
    if (card) return card;
  }
  return null;
}
export function rememberResource(key, value, persist = true) {
  if (typeof window === 'undefined' || value == null || value.redirectTo) return;
  const meta = value._catalogCache;
  const items = Array.isArray(value) ? value : Array.isArray(value.items) ? value.items : [value, ...(value.variantGroup?.items || [])];
  const saleExpiry = Math.min(...items.map(item => Date.parse(item?.saleValidUntil)).filter(Number.isFinite),
    ...items.map(item => Date.parse(item?.nextSaleStartsAt)).filter(time => time > Date.now()));
  const now = Date.now();
  const confirmed = Number.isFinite(meta?.generatedAt) && Number.isFinite(meta?.freshUntil) && Number.isFinite(meta?.staleUntil);
  const freshUntil = confirmed ? Math.min(meta.freshUntil, saleExpiry) : Math.min(now + TTL, saleExpiry);
  // A brand revisit can reuse the cards while fetching current prices. The
  // original metadata still controls freshness and outage fallback.
  const staff = key.startsWith('admin:');
  const brandPreview = (confirmed || staff) && !staleCatalog(value) &&
    persistentCatalogKey(staff ? 'listing:' + key.slice('admin:'.length) : key) === 'brand';
  const retainUntil = brandPreview ? (confirmed ? meta.generatedAt : now) + BRAND_PREVIEW_RETAIN
    : confirmed ? Math.min(meta.staleUntil, meta.generatedAt + RETAIN) : Math.min(now + RETAIN, saleExpiry);
  if (entries.get(key)?.value?._catalogCache?.generatedAt > meta?.generatedAt) return;
  const entry = { value, freshUntil: staleCatalog(value) ? 0 : freshUntil, retainUntil };
  entries.delete(key);
  entries.set(key, entry);
  if (key.startsWith('listing:') || key.startsWith('admin:')) {
    if (Array.isArray(value.items)) listingChecks.set(value, { freshUntil });
    const listings = [...entries.keys()].filter(candidate => candidate.startsWith('listing:') || candidate.startsWith('admin:'));
    if (listings.length > 24) entries.delete(listings[0]);
  }
  while (entries.size > 100) entries.delete(entries.keys().next().value);
  if (persist && confirmed && freshUntil > now) void writeCatalogDisk(key, entry, () => entries.get(key) === entry);
}

function listingAffected(key, changes, configuration) {
  if (!changes || !key.includes(':page?')) return true;
  const query = new URLSearchParams(key.slice(key.indexOf(':page?') + 6));
  const department = query.get('department') || 'satovi';
  const path = (query.get('pathname') || '').replace(/\/$/, '');
  const params = new URLSearchParams(query.get('params') || '');
  const filters = [...params.getAll('brand'), ...params.getAll('brend')];
  const paths = [...(path.startsWith('/brend/') ? [path] : []), ...filters.map(brandUrl)];
  return changes.some(change => {
    if (change.department !== department) return false;
    if (!paths.length) return true;
    if (change.brandPaths) return paths.some(path => change.brandPaths.includes(path));
    if (!change.brand) return true;
    // A local save can arrive before its committed database notification.
    if (paths.includes(brandUrl(change.brand))) return true;
    return filterUrlEntries(configuration).some(({ node, options }) => node.sources?.includes('brand') &&
      options.some(({ option, slug }) => (paths.includes('/brend/' + slug) || paths.includes(brandUrl(option.label))) &&
        option.conditions.some(rule => rule.source !== 'brand' || rule.values.includes(change.brand))));
  });
}

export function catalogAffected(key, value, detail = {}) {
  const listing = key.startsWith('listing:') || key.startsWith('admin:') || key.startsWith('collections:');
  if (detail.scope === 'staff-listings') return key.startsWith('admin:') && listingAffected(key, detail.changes, value?.configuration);
  if (detail.scope === 'listings') {
    if (listing) {
      if (detail.changes === undefined || detail.changes.length && listingAffected(key, detail.changes)) return true;
      return Boolean(detail.cardKeys?.length && (!value || value.items?.some(item => detail.cardKeys.includes(item.catalogChangeKey))));
    }
    const keys = detail.productKeys;
    if (key.startsWith('product:') || key.startsWith('variants:')) {
      const current = value?.variantGroup?.items || value?.items || [];
      return !keys?.length || !value || (key.startsWith('product:') && !value.catalogChangeKey) ||
        keys.includes(value.catalogChangeKey) || current.some(item => keys.includes(item.catalogChangeKey));
    }
    return false;
  }
  if (listing && detail.listingsViaDatabase) return false;
  if (listing && detail.changes) return listingAffected(key, detail.changes, value?.configuration);
  if (detail.scope === 'staff') return key.startsWith('admin:') || key.startsWith('product:staff:');
  if (detail.scope === 'filters') return key.startsWith('listing:') || key.startsWith('admin:');
  if (detail.scope === 'variants') return key.startsWith('product:') || key.startsWith('variants:') || key.startsWith('listing:');
  const slugs = [detail.slug, detail.previousSlug].filter(Boolean);
  const ids = [detail.id, detail.productId].filter(Boolean);
  const matches = product => slugs.includes(product?.slug) || ids.includes(product?.id) || ids.includes(product?.productId);
  if (key.startsWith('product:')) {
    if (slugs.some(slug => key.endsWith(':' + slug)) || matches(value) || value?.variantGroup?.items?.some(matches)) return true;
    return !value && ids.length > 0 || (!slugs.length && !ids.length);
  }
  if (key.startsWith('variants:') || key.startsWith('related:')) {
    return !slugs.length && !ids.length || !value || slugs.some(slug => key.endsWith(':' + slug)) ||
      (Array.isArray(value) ? value : value.items || []).some(matches);
  }
  // Additions, visibility and price changes can change membership, order and
  // facet counts even when the affected card was on a different page.
  return key.startsWith('listing:') || key.startsWith('admin:') || key.startsWith('collections:');
}

function invalidate(matches, disk = false, changedProduct, keepPages = false, keepListingRequests = false) {
  const retain = key => keepPages && /^(?:listing|admin):page\?/.test(key);
  for (const [key, page] of listingPreviews) {
    if (!matches(key, page)) continue;
    if (retain(key)) { noteListingChange(page, changedProduct); continue; }
    noteListingChange(page, null);
    if (!changedProduct) {
      listingPreviews.delete(key);
      continue;
    }
    // Membership and sort order will be confirmed on the next read. Drop any
    // known changed card immediately, including hidden or deleted products.
    const remaining = page.items.filter(item => !changedProduct(item));
    if (remaining.length === page.items.length) continue;
    if (remaining.length) listingPreviews.set(key, { ...page, items: remaining });
    else listingPreviews.delete(key);
  }
  for (const [key, entry] of requests) {
    if (keepListingRequests && key.startsWith('listing:')) continue;
    if (!matches(key, entries.get(key)?.value)) continue;
    requests.delete(key);
    entry.controller.abort();
  }
  for (const [key, entry] of entries) {
    if (!matches(key, entry.value)) continue;
    noteListingChange(entry.value, retain(key) && changedProduct);
    if (retain(key)) entries.set(key, { ...entry, freshUntil: 0 });
    else entries.delete(key);
  }
  if (disk) {
    diskGeneration++;
    void invalidateCatalogDisk(matches, retain);
  }
}
export function invalidateCatalogResource(key) {
  invalidate(candidate => key === candidate, true);
}
export function recheckOpenCatalog() {
  window.dispatchEvent(new CustomEvent(updates, { detail: { scope: 'listings', recheck: true } }));
}
export function handleCatalogInvalidation(detail = {}, broadcast = true) {
  // Staff/public sockets and another tab may all deliver the same database change.
  if (detail.scope === 'listings' && detail.batchId) {
    if (recentListingBatches.has(detail.batchId)) return;
    recentListingBatches.add(detail.batchId);
    if (recentListingBatches.size > 32) recentListingBatches.delete(recentListingBatches.values().next().value);
  }
  const slugs = [detail.slug, detail.previousSlug].filter(Boolean);
  const ids = [detail.id, detail.productId].filter(Boolean);
  const keys = detail.productKeys?.length ? new Set(detail.productKeys) : null;
  const changedProduct = keys
    ? item => !item.catalogChangeKey || keys.has(item.catalogChangeKey)
    : slugs.length || ids.length
      ? item => slugs.includes(item.slug) || ids.includes(item.id) || ids.includes(item.productId)
      : null;
  const matches = (key, value) => {
    if (detail.ready && key.startsWith('admin:')) return false;
    if (detail.ready && key.startsWith('listing:') && value?._catalogCache?.freshUntil > Date.now() &&
        !staleCatalog(value) && (!detail.revision || value.catalogRevision === detail.revision)) return false;
    return catalogAffected(key, value, detail);
  };
  invalidate(matches, detail.scope !== 'staff-listings', changedProduct,
    detail.scope === 'listings' || detail.scope === 'staff-listings' || Boolean(changedProduct), detail.ready);
  window.dispatchEvent(new CustomEvent(updates, { detail }));
  if (broadcast) channel?.postMessage(detail);
}

export const catalogInvalidationEvent = updates;
export async function restoreCatalogResource(key) {
  const start = diskGeneration;
  let timer;
  const stored = await Promise.race([
    readCatalogDisk(key),
    new Promise(resolve => { timer = setTimeout(() => resolve(null), 45); }),
  ]).finally(() => clearTimeout(timer));
  if (!stored || start !== diskGeneration) return null;
  if (!cachedResource(key, true)) {
    rememberResource(key, stored.value, false);
    const entry = entries.get(key);
    if (entry?.value === stored.value) {
      entry.freshUntil = Math.min(entry.freshUntil, stored.freshUntil ?? 0);
      if (!stored.freshUntil) noteListingChange(entry.value, null);
    }
  }
  return cachedResource(key);
}

export function catalogFallback(key, error, value = cachedResource(key)) {
  if (!value?._catalogCache || value._catalogCache.staleUntil <= Date.now() ||
      (error?.status && error.status < 500) || error?.name === 'AbortError') return null;
  return { ...value, _catalogStale: true };
}

let channel;
export function catalogRequestPending(key) {
  const entry = requests.get(key);
  return Boolean(entry && !entry.controller.signal.aborted);
}

export function requestResource(key, loader, { signal, force = false, revalidate = false, cacheResult = true } = {}) {
  if (signal?.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  const stored = cacheResult && !force && !revalidate && cachedResource(key, true);
  if (stored) return Promise.resolve(stored);
  let entry = requests.get(key);
  if (!entry || (force && !entry.force)) {
    // A known catalog change cannot join a read that began before it.
    if (entry) entry.controller.abort();
    const controller = new AbortController();
    entry = { controller, consumers: 0, settled: false, force };
    entry.promise = Promise.resolve().then(() => loader(controller.signal)).then(value => {
      if (cacheResult && !controller.signal.aborted && requests.get(key) === entry) {
        if (value == null || value.redirectTo) {
          entries.delete(key);
          listingPreviews.delete(key);
          diskGeneration++;
          void invalidateCatalogDisk(candidate => candidate === key);
        } else if (!staleCatalog(value)) rememberResource(key, value);
      }
      return value;
    }).catch(error => {
      if (requests.get(key) === entry && [401, 403, 404, 410].includes(error.status)) {
        if (key.startsWith('admin:') && [401, 403].includes(error.status)) {
          invalidate(candidate => candidate.startsWith('admin:'));
        } else {
          invalidateCatalogResource(key);
        }
      }
      throw error;
    }).finally(() => {
      entry.settled = true;
      if (requests.get(key) === entry) requests.delete(key);
    });
    requests.set(key, entry);
  }
  entry.consumers++;
  return new Promise((resolve, reject) => {
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      signal?.removeEventListener('abort', abort);
      entry.consumers--;
      if (!entry.consumers && !entry.settled) {
        // A route transition releases the prefetch just before the next page subscribes.
        setTimeout(() => {
          if (entry.consumers || entry.settled || requests.get(key) !== entry) return;
          entry.controller.abort();
          requests.delete(key);
        }, 0);
      }
    };
    const abort = () => { release(); reject(new DOMException('Aborted', 'AbortError')); };
    signal?.addEventListener('abort', abort, { once: true });
    entry.promise.then(value => { if (!released) { release(); resolve(value); } },
      error => { if (!released) { release(); reject(error); } });
  });
}
if (typeof window !== 'undefined') {
  window.addEventListener('daja:consent-state', event => {
    if (!event.detail.preferences || !event.detail.ready) listingPreviews.clear();
  });
  onStaffAccessTokenChange(() => invalidate(key => catalogAffected(key, null, { scope: 'staff' })));
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('daja-public-catalog-v2');
    channel.onmessage = event => { if (event.data) handleCatalogInvalidation(event.data, false); };
  }
  window.addEventListener('daja:products-changed', event => {
    const { type, product, slug, id, previousSlug, staff, cacheInvalidated, created, mediaOnly, previousProduct } = event.detail || {};
    if (cacheInvalidated && !previousSlug) return;
    const affected = previousProduct ? [previousProduct, product] : created || mediaOnly ? [product] : [];
    const changes = affected.length && affected.every(item => item?.department && typeof item.brand === 'string')
      ? affected.map(({ department, brand }) => ({ department, brand })) : undefined;
    handleCatalogInvalidation({ type, slug: slug || product?.slug, id: id || product?.id,
      productId: product?.productId, previousSlug, listingsViaDatabase: cacheInvalidated,
      changes, ...(staff ? { staff: true } : {}) });
  });
  window.addEventListener('daja:variant-groups-changed', event => handleCatalogInvalidation({ scope: 'variants', listingsViaDatabase: event.detail?.listingsViaDatabase }));
  window.addEventListener('daja:filters-changed', () => handleCatalogInvalidation({ scope: 'filters' }));
}
