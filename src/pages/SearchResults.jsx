import { useStorefront } from '../localization/StorefrontContext.jsx';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, RefreshCw, ArrowRight, X } from 'lucide-react';
import useCatalogSearch from '../hooks/useCatalogSearch.js';
import { rememberSearch } from '../services/recentSearches.js';
import SearchResultFilters from '../components/search/SearchResultFilters.jsx';
import { searchProductHref } from '../utils/searchProductHref.js';
import ProductCard from '../components/ProductCard.jsx';
import SEOHead from '../components/seo/SEOHead.jsx';
import { useAuth, useStaffCatalogScope } from '../hooks/useAuth.js';
import { isAdminEmail } from '../services/dajaPlatform.js';
import '../components/ProductGrid.css';
import './SearchResults.css';

const departments = [{ id: '', label: 'Sve' }, { id: 'satovi', label: 'Satovi' }, { id: 'daljinski', label: 'Daljinski' }, { id: 'baterije', label: 'Baterije' }, { id: 'naocare', label: 'Naočare' }];
export default function SearchResults() {
  const { t: translateText } = useStorefront();

  const { user } = useAuth();
  const showStock = isAdminEmail(user?.email);
  const staffScope = useStaffCatalogScope();
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') || '').slice(0, 120);
  const department = departments.some((item) => item.id === params.get('department')) ? params.get('department') || undefined : undefined;
  const preferDepartment = departments.find(item => item.id === params.get('preferDepartment'))?.id || undefined;
  const sort = ['price_asc', 'price_desc'].includes(params.get('sort')) ? params.get('sort') : 'relevance';
  const literal = params.get('literal') === 'yes';
  const facets = params.getAll('filter').sort().join(',');
  const stock = params.get('stock') === 'yes';
  const min = params.get('min') || undefined;
  const max = params.get('max') || undefined;
  const queryKey = JSON.stringify([q, department, preferDepartment, sort, literal, staffScope, facets, stock, min, max]);
  const [page, setPage] = useState({ key: queryKey, cursor: undefined, items: [] });
  const [field, setField] = useState(q);
  const cursor = page.key === queryKey ? page.cursor : undefined;
  const { data, loading, error, retry } = useCatalogSearch({ q, mode: 'results', department, preferDepartment, sort, cursor, literal, facets, stock, min, max });
  const revisionChanged = Boolean(cursor && data?.revision && page.revision !== data.revision);
  const previousItems = page.key === queryKey && !revisionChanged ? page.items : [];
  const items = useMemo(() => [...previousItems, ...(revisionChanged ? [] : data?.items || [])].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index), [previousItems, data, revisionChanged]);
  useEffect(() => { setField(q); }, [q]);
  useEffect(() => {
    if (page.key !== queryKey || revisionChanged) setPage({ key: queryKey, cursor: undefined, items: [] });
  }, [page.key, queryKey, revisionChanged]);
  function update(key, value) {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    if (key === 'q') {
      next.delete('literal');
      if (value && !staffScope) rememberSearch(value);
    }
    if (key === 'department' && value) {
      const keep = next.getAll('filter').filter(id => id.startsWith(value + ':'));
      next.delete('filter');
      for (const id of keep) next.append('filter', id);
    }
    setParams(next);
  }
  function relaxFilter(item) {
    const next = new URLSearchParams(params);
    if (item.parameter === 'filter') {
      const keep = next.getAll('filter').filter(id => !item.values.includes(id));
      next.delete('filter');
      for (const id of keep) next.append('filter', id);
    } else next.delete(item.parameter);
    setParams(next);
  }
  function submit(event) {
    event.preventDefault();
    const query = field.trim();
    if (query.length >= 2) update('q', query);
  }
  function loadMore() { if (data?.nextCursor) setPage({ key: queryKey, items, cursor: data.nextCursor, revision: data.revision }); }
  const shown = q.trim().length >= 2;
  return <div className="search-results">
    <SEOHead title={q ? translateText('Pretraga za: {query}', {query:q}) : translateText('Pretraga')} description={translateText("Pretražite modele, brendove, kolekcije i osobine proizvoda u DajaShop-u.")} noIndex />
    <div className="search-results__breadcrumb"><Link to="/">{translateText("Početna")}</Link><span>/</span><span>{translateText("Pretraga")}</span></div>
    <header className="search-results__heading"><div><span>{translateText("Pronađi svoj sledeći izbor")}</span><h1>{q ? translateText('Pretraga za: {query}', {query:q}) : translateText('Pretraga proizvoda')}</h1></div>
      <form onSubmit={submit} className="search-results__form"><Search size={19} aria-hidden="true" /><input value={field} maxLength={120} onChange={(event) => setField(event.target.value)} placeholder={translateText("Model, brend ili osobine…")} aria-label={translateText("Unesi pretragu")} inputMode="search" enterKeyHint="search" /><button disabled={field.trim().length < 2} aria-label={translateText("Pretraži")}><ArrowRight size={19} /></button></form>
    </header>
    {shown && <div className="search-results__toolbar"><div className="search-results__departments" aria-label={translateText("Odeljenje")}>{departments.map((item) => <button key={item.id} type="button" aria-pressed={(department || '') === item.id} className={(department || '') === item.id ? 'is-active' : ''} onClick={() => update('department', item.id)}>{translateText(item.label)}</button>)}</div>
      <label>{translateText("Sortiraj ")}<select value={sort} onChange={(event) => update('sort', event.target.value)}><option value="relevance">{translateText("Relevantnost")}</option><option value="price_asc">{translateText("Cena: niža prvo")}</option><option value="price_desc">{translateText("Cena: viša prvo")}</option></select></label></div>}
    {shown && <SearchResultFilters key={JSON.stringify([q, department, staffScope])} data={data} params={params} onChange={setParams} departments={departments} />}
    {data?.appliedCorrection && <div className="search-results__correction" role="status">{translateText("Prikazujemo rezultate za „")}{translateText(data.appliedCorrection.label || data.appliedCorrection.query)}“. <button type="button" onClick={()=>update('literal','yes')}>{translateText("Traži originalni unos")}</button></div>}
    {data?.conditions?.length > 0 && <div className="search-results__recognized" aria-label={translateText("Prepoznati uslovi")}>{data.conditions.map(condition => <button type="button" key={condition.id} onClick={()=>update('q',condition.query)} aria-label={translateText(`Ukloni uslov: ${condition.label}`)}>{translateText(condition.label)}<X size={13}/></button>)}</div>}
    <div className="search-results__status" role="status" aria-live="polite">{translateText(loading ? 'Učitavanje rezultata…' : error ? '' : data && shown ? `${data.total} proizvoda odgovara pretrazi` : 'Unesi model, brend ili osobine proizvoda. Dovoljna su dva znaka da počnemo.')}</div>
    {error && <div className="search-results__error">{translateText("Pretraga trenutno nije dostupna.")}<button type="button" onClick={retry}><RefreshCw size={15} />{translateText(" Pokušaj ponovo")}</button></div>}
    {!error && data?.message && <div className="search-results__empty"><p>{translateText(data.message)}</p>{data.corrections?.length > 0 && <div><span>{translateText("Da li ste mislili…?")}</span>{data.corrections.map((item) => <button key={item.query} type="button" onClick={() => update('q', item.query)}>{translateText(item.label)}</button>)}</div>}</div>}
    {data?.total === 0 && Boolean(data.relaxations?.length || data.filterRelaxations?.length) &&
      <div className="search-results__recognized">
        {data.relaxations?.map(item => <button key={item.query} type="button" onClick={() => update('q', item.query)}>
          {translateText('Ukloni uslov „{label}“', { label: translateText(item.label) })} ({item.count})
        </button>)}
        {data.filterRelaxations?.map(item => <button key={item.parameter + item.values.join(',')} type="button" onClick={() => relaxFilter(item)}>
          {translateText('Ukloni filter „{label}“', { label: translateText(item.label) })} ({item.count})
        </button>)}
      </div>}
    {items.length > 0 && <div className="product-grid">{items.map((product) => <div className="search-results__card" key={product.id}><ProductCard p={product} productHref={searchProductHref(product)} showPurchase={product.isVisible !== false} />{showStock && <span className={`search-results__stock ${product.inStock ? 'is-available' : ''}`}>{translateText(product.inStock ? 'Na stanju' : 'Nema na stanju')}</span>}</div>)}</div>}
    {!loading && !error && data?.similar?.length > 0 && <section className="search-results__similar"><h2>{translateText("Slični rezultati")}</h2><p>{translateText("Ovi proizvodi odstupaju od jednog uslova. Razlika je označena uz svaki proizvod.")}</p><div className="product-grid">{data.similar.map(({product,reason})=><div className="search-results__card" key={product.id}><ProductCard p={product} productHref={searchProductHref(product)} showPurchase={product.isVisible !== false}/><span className="search-results__difference">{translateText(reason)}</span></div>)}</div></section>}
    {data?.nextCursor && <button type="button" className="search-results__more" disabled={loading} onClick={loadMore}>{translateText("Prikaži još proizvoda")}</button>}
    {loading && previousItems.length > 0 && <div className="search-results__status">{translateText("Učitavanje narednih proizvoda…")}</div>}
    {shown && !loading && !error && data?.total === 0 && data?.recommendations?.length > 0 && !items.length && <section className="search-results__recommendations"><h2>{translateText("Možda će vam se svideti")}</h2><div className="product-grid">{data.recommendations.map((product) => <div className="search-results__card" key={product.id}><ProductCard p={product} productHref={searchProductHref(product)} />{showStock && <span className={`search-results__stock ${product.inStock ? 'is-available' : ''}`}>{translateText(product.inStock ? 'Na stanju' : 'Nema na stanju')}</span>}</div>)}</div></section>}
  </div>;
}
