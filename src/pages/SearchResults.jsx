import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigationType, useSearchParams } from 'react-router-dom';
import { useStorefront } from '../localization/StorefrontContext.jsx';
import { useAuth, useStaffCatalogScope } from '../hooks/useAuth.js';
import useCatalogSearch from '../hooks/useCatalogSearch.js';
import { isAdminEmail } from '../services/dajaPlatform.js';
import { rememberSearch } from '../services/recentSearches.js';
import { backgroundCatalogAllowed } from '../services/catalogPreparation.js';
import { searchProductHref, searchProductLabel } from '../utils/searchProductHref.js';
import { configuredFilterChips } from '../utils/filterConfiguration.js';
import { applySearchFilters, clearSearchFilters, createSearchFilters, searchDepartments, searchRanges } from '../utils/searchResultFilters.js';
import CatalogListingLayout from '../components/CatalogListingLayout.jsx';
import CatalogListingFooter from '../components/CatalogListingFooter.jsx';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import { CatalogSkeleton } from '../components/LoadingSkeletons.jsx';
import ProductCard from '../components/ProductCard.jsx';
import SEOHead from '../components/seo/SEOHead.jsx';
import '../components/ProductGrid.css';
import './SearchResults.css';

const sortOptions = [
  { value: 'relevance', label: 'Relevantnost' },
  { value: 'price_asc', label: 'Cena od najniže' },
  { value: 'price_desc', label: 'Cena od najviše' },
];

export default function SearchResults() {
  const { t, money, language } = useStorefront();
  const { user } = useAuth();
  const showStock = isAdminEmail(user?.email);
  const staffScope = useStaffCatalogScope();
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') || '').slice(0, 120);
  const shown = q.trim().length >= 2;
  const department = searchDepartments.find(item => item.id === params.get('department'))?.id;
  const preferDepartment = searchDepartments.find(item => item.id === params.get('preferDepartment'))?.id;
  const sort = sortOptions.find(item => item.value === params.get('sort'))?.value || 'relevance';
  const requested = Number(params.get('page'));
  const page = Number.isSafeInteger(requested) && requested > 0 && requested <= 1_000_000 ? requested : 1;
  const navigationType = useNavigationType();
  const previousPage = useRef({ q, page });
  useEffect(() => {
    const last = previousPage.current;
    previousPage.current = { q, page };
    if (navigationType !== 'POP' && (page !== last.page || q !== last.q)) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [page, q, navigationType]);
  const footerRef = useRef(null);
  const { data, loading, error, retry, preparePage } = useCatalogSearch({
    q, mode: 'results', department, preferDepartment, sort, page, literal: params.get('literal') === 'yes',
    facets: params.getAll('filter').sort().join(','), stock: params.get('stock') === 'yes',
    min: params.get('min') || undefined, max: params.get('max') || undefined, ranges: searchRanges(params),
  });
  const nextPage = data?.nextCursor && data.page ? data.page + 1 : null;
  useEffect(() => {
    const footer = footerRef.current;
    if (!footer || !nextPage || !backgroundCatalogAllowed() || typeof IntersectionObserver === 'undefined') return undefined;
    const controller = new AbortController();
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting) || document.visibilityState !== 'visible') return;
      observer.disconnect();
      preparePage(nextPage, controller.signal);
    }, { rootMargin: '0px 0px 650px 0px' });
    observer.observe(footer);
    return () => { observer.disconnect(); controller.abort(); };
  }, [nextPage, preparePage]);

  // Keep the panel mounted while another page or filter choice is loading.
  const scope = JSON.stringify([q, department, language, staffScope]);
  const [previous, setPrevious] = useState(null);
  useEffect(() => {
    if (data) setPrevious({ scope, filterGroups: data.filterGroups, availableCount: data.availableCount, priceCeiling: data.priceCeiling });
  }, [data, scope]);
  const panel = data || (previous?.scope === scope ? previous : null);
  const filters = useMemo(() => createSearchFilters(panel, params, t), [panel, params, t]);

  function change(key, value) {
    const next = new URLSearchParams(params);
    next.delete('page');
    if (value) next.set(key, value); else next.delete(key);
    if (key === 'q') {
      next.delete('literal');
      if (value) rememberSearch(value, staffScope, '/search?' + next.toString());
    }
    setParams(next);
  }
  function changeFilters(selection) {
    setParams(applySearchFilters(params, selection));
  }
  function removeChip(chip) {
    const next = new URLSearchParams(filters.params);
    if (chip.key.startsWith('range:')) {
      const id = chip.key.slice(6);
      next.delete('cf_min_' + id);
      next.delete('cf_max_' + id);
    } else next.delete(chip.key, chip.val);
    changeFilters(next);
  }
  function relaxFilter(item) {
    const next = new URLSearchParams(params);
    next.delete('page');
    if (item.parameter === 'filter') {
      for (const id of item.values) next.delete('filter', id);
    } else next.delete(item.parameter);
    setParams(next);
  }
  function pageUrl(number) {
    const next = new URLSearchParams(params);
    if (number > 1) next.set('page', number); else next.delete('page');
    return { pathname: '/search', search: '?' + next.toString() };
  }
  const visibleChips = configuredFilterChips(filters.params, filters.configuration, { t, money });
  const selectedOptions = new Set(visibleChips.map(chip => chip.val));
  const chips = visibleChips
    .map(chip => ({ id: chip.key + ':' + chip.val, label: chip.label, remove: () => removeChip(chip) }));
  // Old URLs may reference a filter removed from the published configuration.
  for (const id of params.getAll('filter')) {
    if (!data || selectedOptions.has(id)) continue;
    chips.push({ id: 'unavailable:' + id, label: t('Nedostupan filter'), remove: () => relaxFilter({ parameter: 'filter', values: [id] }) });
  }
  const manualCount = chips.length;
  const hasManualFilters = manualCount > 0 || Boolean(searchRanges(params));
  const clear = () => setParams(clearSearchFilters(params));
  for (const condition of data?.conditions || []) {
    chips.push({ id: 'query:' + condition.id, label: t(condition.label), remove: () => change('q', condition.query) });
  }

  function cards(products, reasons) {
    return <div className="product-grid">{products.map((product, index) => {
      const card = <ProductCard key={product.id} p={product} priority={!reasons && index < 4}
        productHref={searchProductHref(product)} showPurchase={product.isVisible !== false}
        onProductOpen={() => rememberSearch(searchProductLabel(product), staffScope, searchProductHref(product))} />;
      if (!showStock && !reasons) return card;
      return <div key={product.id}>{card}
        {showStock && <small className={product.inStock ? 'text-emerald-700' : 'text-neutral-500'}>{t(product.inStock ? 'Na stanju' : 'Nema na stanju')}</small>}
        {reasons && <p className="catalog__description">{t(reasons[index])}</p>}
      </div>;
    })}</div>;
  }

  const title = shown ? t('Pretraga za: {query}', { query: q }) : t('Pretraga');
  const summary = loading ? t('Učitavanje proizvoda…') : data ? t('Ukupno {total} proizvoda', { total: data.total }) : '';
  const trail = [{ label: 'Pretraga', href: pageUrl(1) }];
  return <div className="catalog-page search-listing">
    <SEOHead title={title} description={t('Pretražite modele, brendove, kolekcije i osobine proizvoda u DajaShop-u.')} noIndex />
    {!shown ? <>
      <Breadcrumbs trail={trail} />
      <h1 className="catalog__title text-2xl font-bold text-text">{title}</h1>
      <p className="catalog__description">{t('Unesi model, brend ili osobine proizvoda. Dovoljna su dva znaka da počnemo.')}</p>
    </> : <CatalogListingLayout
      title={title} trail={trail} chips={chips}
      onClear={hasManualFilters ? clear : undefined} clearLabel="Ukloni sve filtere"
      summary={<span role="status">{summary}</span>} sort={sort} sortOptions={sortOptions} onSort={value => change('sort', value)}
      filterProps={{ ...filters, department, onParams: changeFilters, facetsPending: loading, configurationLoading: loading && !panel }}
      filterCount={manualCount} scrollKey={params.toString()}
      notice={data?.appliedCorrection && <p className="catalog__description" role="status">
        {t('Prikazujemo rezultate za „{query}“.', { query: data.appliedCorrection.label || data.appliedCorrection.query })}{' '}
        <button type="button" className="underline" onClick={() => change('literal', 'yes')}>{t('Traži originalni unos')}</button>
      </p>}
    >
      {loading && !data && <CatalogSkeleton count={4} square={department === 'naocare'} />}
      {error && <div className="search-listing__message" role="alert"><p>{t('Pretraga trenutno nije dostupna.')}</p>
        <button type="button" className="underline" onClick={retry}>{t('Pokušaj ponovo')}</button>
      </div>}
      {data?.message && <div className="search-listing__message">
        <p>{t(data.message)}</p>
        {data.corrections?.length > 0 && <p>{t('Da li ste mislili…?')}</p>}
        {data.corrections?.map(item => <button className="catalog__pill" type="button" key={item.query} onClick={() => change('q', item.query)}>{t(item.label)}</button>)}
        {data.relaxations?.map(item => <button className="catalog__pill" type="button" key={item.query} onClick={() => change('q', item.query)}>
          {t('Ukloni uslov „{label}“', { label: t(item.label) })} ({item.count})
        </button>)}
        {data.filterRelaxations?.map(item => <button className="catalog__pill" type="button" key={item.parameter + item.values.join(',')} onClick={() => relaxFilter(item)}>
          {t('Ukloni filter „{label}“', { label: t(item.label) })} ({item.count})
        </button>)}
        {hasManualFilters && <button type="button" className="catalog__pill catalog__pill--danger" onClick={clear}>{t('Ukloni sve filtere')}</button>}
      </div>}
      {data?.items?.length > 0 && <div className="catalog__cards">{cards(data.items)}</div>}
      {data?.total > 0 && <CatalogListingFooter footerRef={footerRef} page={data.page || 1} total={data.total} perPage={data.perPage || 32} count={data.items.length} getPageUrl={pageUrl} />}
      {data?.similar?.length > 0 && <section className="mt-8">
        <h2 className="text-xl font-bold">{t('Slični rezultati')}</h2>
        <p className="catalog__description">{t('Ovi proizvodi odstupaju od jednog uslova. Razlika je označena uz svaki proizvod.')}</p>
        {cards(data.similar.map(item => item.product), data.similar.map(item => item.reason))}
      </section>}
      {data?.total === 0 && data.recommendations?.length > 0 && <section className="mt-8">
        <h2 className="mb-4 text-xl font-bold">{t('Možda će vam se svideti')}</h2>
        {cards(data.recommendations)}
      </section>}
    </CatalogListingLayout>}
  </div>;
}
