import {watchStories} from '../data/watchStories.js';
import {watchArticles,articlePath} from '../data/watchArticles.js';
import { catalogLandings, catalogLanding } from '../data/catalogLandings.js';
import { legacyListing } from '../utils/legacyListing.js';
import { catalogPageRequest } from '../utils/catalogPageRequest.js';
import { isBrandPath } from '../utils/catalogUrls.js';
import { serviceCatalog } from '../data/serviceCatalog.js';
import { stripLanguagePrefix } from '../localization/paths.js';

const HOME_DATA_BUDGET = 1500;

export const PUBLIC_PATHS = new Set([
  ...watchStories.map(story=>`/magazin/brendovi/${story.slug}`),
  ...watchArticles.map(articlePath),
  ...catalogLandings.map(page => page.path),
  '/kolekcije-satova', '/', '/catalog', '/muski-satovi', '/zenski-satovi', '/naocare',
  '/baterije', '/daljinski', '/ostalo', '/about', '/contact', '/faq', '/usluge', '/graviranje',
  ...serviceCatalog.map(service => service.path),
]);
export const CATALOG_DEPARTMENTS = {
  '/catalog': 'satovi', '/muski-satovi': 'satovi', '/zenski-satovi': 'satovi',
  '/naocare': 'naocare', '/baterije': 'baterije', '/daljinski': 'daljinski',
};
export const isProductPath = path => /^\/product\/[^/]+\/?$/.test(path);
export const catalogDepartment = path => CATALOG_DEPARTMENTS[path] || (isBrandPath(path) || catalogLanding(path) ? 'satovi' : null);

export function publicCacheSeconds(data, maximum = 60) {
  const sales = [data.product, ...(data.catalog || []), ...(data.catalogPage?.items || []), ...(data.homeProducts?.items || []), ...(data.engravingProducts?.items || []), ...(data.relatedVariants || []), ...(data.relatedProducts || []), ...(data.collectionPreviews?.groups || []).flatMap(group=>group.items || [])].filter(item => item?.saleValidUntil);
  return sales.reduce((seconds, item) => Math.min(seconds,
    Math.max(0, Math.floor((new Date(item.saleValidUntil).getTime() - Date.now()) / 1000) || 0)), maximum);
}

async function withinBudget(result, budget) {
  let timer;
  try {
    return await Promise.race([result, new Promise(resolve => {
      timer = setTimeout(() => resolve(null), budget);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

export async function loadPage(url, apiBase, readProduct, readCatalog, readPublicApi, requestHeaders = {}, fetchCatalog) {
  const path = stripLanguagePrefix(url.pathname).replace(/\/+$/, '') || '/';
  const api = async (route, optional = false, budget, cacheable = true) => {
    try {
      const loader = async () => {
        const response = fetchCatalog ? await fetchCatalog(route, optional ? 3000 : 8000) : await fetch(`${apiBase}${route}`, { signal: AbortSignal.timeout(optional ? 3000 : 8000), headers: requestHeaders });
        if (!response.ok) { const error = new Error(`Public catalog response: ${response.status}`); error.status = response.status; throw error; }
        const body = await response.json();
        return body?.data ?? body;
      };
      const result = cacheable && readPublicApi ? readPublicApi(route, loader) : loader();
      return await (budget ? withinBudget(result, budget) : result);
    } catch (error) {
      if (optional) return null;
      throw error;
    }
  };
  const catalogLoader = async () => {
    const items = [];
    const cursors = new Set();
    let cursor;
    do {
      const page = await api(`/public/catalog/products?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      if (!Array.isArray(page.items)) throw new Error('Invalid public catalog');
      items.push(...page.items);
      cursor = page.nextCursor;
      if (cursor && cursors.has(cursor)) throw new Error('Repeated catalog cursor');
      if (cursor) cursors.add(cursor);
    } while (cursor);
    return items;
  };
  const data = { catalog: null, product: null, filters: {}, filterVersions: {}, relatedVariants: [], relatedProducts: [] };
  const engravingRequest = path === '/graviranje' && !url.searchParams.get('slug')
    ? catalogPageRequest('satovi', new URLSearchParams()) : null;
  const department = catalogDepartment(path);
  const variant = isProductPath(path) ? url.searchParams.get('variant') : null;
  const productLoader = async () => {
    if (variant && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(variant)) return { missing: true };
    const slug = path.split('/')[2];
    const route = '/public/catalog/products/' + encodeURIComponent(decodeURIComponent(slug));
    try {
      return variant ? await api(route + '?variant=' + encodeURIComponent(variant), false, undefined, false) : await api(route);
    }
    catch (error) {
      if (error.status === 404) return { missing: true };
      throw error;
    }
  };
  // The listing returns its filter configuration in the same response.
  const requestKey = department ? catalogPageRequest(department, url.searchParams, undefined, path) : null;
  let configuration = null;
  let filters = null;
  const listingLoader = async (route) => {
    try {
      const result = await api(`/public/catalog/${route}`);
      if (department && result.pathname !== path) {
        // Compatibility while the additive backend endpoint is deploying.
        filters = await api(`/public/catalog/filters/${department}`);
        configuration = filters?.configuration ?? null;
        const [{ decodeCatalogParams }, { configuredFilterParams }] = await Promise.all([
          import('../utils/catalogUrls.js'), import('../utils/filterConfiguration.js'),
        ]);
        const legacyParams = configuredFilterParams(decodeCatalogParams(url.searchParams, configuration, path), configuration);
        return await api(`/public/catalog/${catalogPageRequest(department, legacyParams)}`);
      }
      return result;
    }
    catch (error) {
      if (error.status !== 404) throw error;
      return legacyListing(await (readCatalog ? readCatalog(catalogLoader) : catalogLoader()),route,configuration);
    }
  };
  // The home page has its own content and can load recommendations in the browser.
  const homeListing = path === '/'
    ? withinBudget(listingLoader('home').catch(() => null), HOME_DATA_BUDGET)
    : null;
  const [product, listing, variants, collectionPreviews, homeHero] = await Promise.all([
    isProductPath(path) ? (readProduct && !variant ? readProduct(productLoader) : productLoader()) : null,
    requestKey ? listingLoader(requestKey) : engravingRequest ? listingLoader(engravingRequest) : homeListing,
    isProductPath(path) ? api(`/public/catalog/products/${encodeURIComponent(decodeURIComponent(path.split('/')[2]))}/variants`, true, 250) : null,
    path === '/kolekcije-satova' || path.startsWith('/magazin/brendovi/') ? api('/public/catalog/collections', true) : null,
    path === '/' ? api('/public/catalog/hero-slides', true, HOME_DATA_BUDGET) : null,
  ]);
  if (product?.missing) return { missing: true };
  if (product?.redirectTo) return { redirectTo: product.redirectTo };
  data.collectionPreviews = collectionPreviews;
  data.product = product?.product || product;
  if (engravingRequest) {
    const { configuration: _configuration, ...listingData } = listing;
    data.engravingProducts = { ...listingData, requestKey: engravingRequest };
  }
  if (department) {
    data.filters[department] = listing?.configuration ?? configuration;
    data.filterVersions[department] = listing?.configurationVersion ?? filters?.version;
    const { configuration: _configuration, ...listingData } = listing;
    data.catalogPage = { ...listingData, requestKey };
  }
  if (path === '/') {
    data.homeProducts = Array.isArray(listing?.items) ? { ...listing, requestKey: 'home' } : null;
    data.homeHero = Array.isArray(homeHero?.slides) ? homeHero : null;
  }
  data.relatedVariants = variants?.items || [];
  data.variantGroupId = variants?.groupId || null;
  data.variantGroupCache = variants?._catalogCache || null;
  // Empty successful results are seeds too; failed optional requests can retry in the browser.
  data.relatedVariantsLoaded = Array.isArray(variants?.items);
  return data;
}
