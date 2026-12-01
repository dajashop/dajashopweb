import { useLayoutEffect, useRef, useState } from 'react';
import { searchResultsHref } from '../../utils/searchContext.js';
import { currentCatalogPrice } from '../../services/catalogResourceCache.js';
import { searchProductHref } from '../../utils/searchProductHref.js';
import ProgressiveImage from '../ui/ProgressiveImage.jsx';
import { useStorefront } from '../../localization/StorefrontContext.jsx';
import { ArrowUpRight, ArrowRight, History, PackageSearch, RefreshCw, Search, Watch, X } from 'lucide-react';


export function SearchProductRow({ product, ...props }) {
  const { t: translateText, money, localizePath } = useStorefront();

  const current = currentCatalogPrice(product);
  const price = money(current.salePrice ?? current.price);
  return <a href={localizePath(searchProductHref(product))} className="live-search__product" title={translateText(product.inStock ? undefined : 'Nema na stanju')}
    aria-label={translateText(`${product.brand || ''} ${product.name}, ${price}${product.inStock ? '' : ', nema na stanju'}`)} {...props}>
    <span className="live-search__thumbnail">{product.thumbnailUrl || product.image
      ? <ProgressiveImage src={product.thumbnailUrl || product.image} alt="" loading="eager" decoding="async" /> : <Watch size={38} aria-hidden="true" />}</span>
    <span className="live-search__product-info">{product.brand && <small>{translateText(product.brand)}</small>}<strong>{translateText(product.name)}</strong><span className="live-search__price">{translateText(price)}</span>{product.isVisible === false && <small>{translateText('Proizvod je sakriven')}</small>}</span>
  </a>;
}
const titles = { brands: 'Brendovi', collections: 'Kolekcije', attributes: 'Osobine i funkcije' };
const departmentNames = { satovi: 'Satovi', daljinski: 'Daljinski', baterije: 'Baterije', naocare: 'Naočare' };
const categories = [
  { label: 'Muški satovi', href: '/muski-satovi' }, { label: 'Ženski satovi', href: '/zenski-satovi' },
  { label: 'Svi satovi', href: '/catalog' }, { label: 'Naočare', href: '/naocare' },
  { label: 'Daljinski', href: '/daljinski' }, { label: 'Baterije', href: '/baterije' }
];

const queryCollator = new Intl.Collator('sr-Latn', { usage: 'search', sensitivity: 'base' });

function SuggestionContext({ context }) {
  const { t } = useStorefront();
  const parts = [];
  if (context?.department && departmentNames[context.department]) {
    parts.push(t('U odeljenju {department}', { department: t(departmentNames[context.department]) }));
  }
  if (context?.brand) parts.push(t('Brend {brand}', { brand: context.brand }));
  if (context?.collection) parts.push(t('Kolekcija {collection}', { collection: context.collection }));
  return <small className="search-query-list__context">{parts.length ? parts.join(' · ') : t('U celom katalogu')}</small>;
}

function SuggestedPhrase({ phrase, query }) {
  const typed = query.trim();
  if (!typed) return phrase;
  const parts = [];
  let start = 0;
  for (let i = 0; i <= phrase.length - typed.length; i++) {
    const match = phrase.slice(i, i + typed.length);
    if (queryCollator.compare(match, typed) === 0) {
      parts.push(phrase.slice(start, i), <strong key={i}>{match}</strong>);
      start = i + typed.length;
      i = start - 1;
    }
  }
  return <>{parts}{phrase.slice(start)}</>;
}

export default function SearchSuggestions({ preferDepartment, previewPhrases = [], data, recent, preferencesAllowed, onForget, onPrivacySettings, onProductSelect, onSearch, loading, error, retry, query, recommendations, onNavigate, onCorrect, onLiteral, literal = false, active, onActive, idPrefix = 'live-search' }) {
  const { t: translateText, localizePath } = useStorefront();
  const matchesRef = useRef(null);
  const refinementsRef = useRef(null);
  const [columns, setColumns] = useState(2);
  const [completionCount, setCompletionCount] = useState(3);
  useLayoutEffect(() => {
    const section = matchesRef.current;
    const measure = () => {
      if (!section.clientWidth) return;
      const style = getComputedStyle(section);
      const minimum = parseFloat(style.getPropertyValue('--search-card-min'));
      const gap = parseFloat(style.getPropertyValue('--search-card-gap'));
      setColumns(Math.max(1, Math.min(3, Math.floor((section.clientWidth + gap) / (minimum + gap)))));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(section);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const group = refinementsRef.current;
    if (!group) return;
    const products = matchesRef.current;
    const viewport = group.closest('.live-search__viewport');
    const heading = group.querySelector('h3');
    const row = group.querySelector('button');
    const siblings = [...group.parentElement.children].filter(section => section !== group);
    const heightWithMargins = element => {
      const style = getComputedStyle(element);
      return element.offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
    };
    function measure() {
      if (!row.offsetHeight) return;
      const occupied = siblings.reduce((height, section) => height + heightWithMargins(section), 0)
        + parseFloat(getComputedStyle(group).marginTop) + heightWithMargins(heading);
      const availableHeight = viewport.closest('.live-search--mobile') ? viewport.clientHeight / 4 : products.offsetHeight - occupied;
      const availableRows = Math.floor(availableHeight / row.offsetHeight);
      setCompletionCount(Math.max(2, Math.min(data.completions.length, availableRows)));
    }
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    [viewport, products, heading, row, ...siblings].forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [data]);
  useLayoutEffect(() => { onActive(-1); }, [columns, completionCount, onActive]);

  const hasQuery = query.trim().length >= 2;
  const groups = data?.groups || {};
  const order = data?.intent === 'collections' ? ['collections', 'brands', 'attributes'] : ['brands', 'collections', 'attributes'];
  const noResults = hasQuery && !loading && !error && !data?.needsAssistance && data?.total === 0;
  const suggestedProducts = noResults ? (recommendations?.length ? recommendations : data?.recommendations || []) : [];
  const previewCount = columns * 2;
  const products = (noResults ? suggestedProducts : data?.items || []).slice(0, previewCount);
  const similar = (data?.similar || []).slice(0, previewCount - products.length);
  let index = 0;
  const option = (onClick, disabled = loading) => {
    const position = index++;
    return { id: `${idPrefix}-option-${position}`, role: 'option', 'aria-selected': active === position,
      'data-search-index': position, 'aria-disabled': disabled || undefined, tabIndex: -1,
      onMouseEnter: () => { if (!disabled) onActive(position); },
      onClick: event => { if (disabled) { event.preventDefault(); return; } onClick(event); } };
  };
  const link = (href, follow = () => onNavigate(href), disabled = loading) => option((event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); follow();
  }, disabled);
  const searchLink = (phrase, disabled = loading) => {
    const href = searchResultsHref(phrase, false, preferDepartment);
    return { href: localizePath(href), ...link(href, () => onSearch(phrase), disabled) };
  };
  const productLink = product => ({
    ...link(searchProductHref(product)),
    onClickCapture: () => { if (!loading) onProductSelect(); },
    onAuxClick: event => { if (!loading && event.button === 1) onProductSelect(); },
  });
  const phrases = loading ? previewPhrases : (data?.querySuggestions || []).map(label =>
    data.querySuggestionContexts?.find(context => context.label === label) || { label });
  const suggestedQueries = hasQuery && !error && phrases?.length > 0 &&
    <section className="search-query-list">
      <h3>{translateText('Predlozi pretrage')}</h3>
      {phrases.map(phrase => <div className="search-query-list__row" key={phrase.label}>
        <a {...searchLink(phrase.label, false)}><Search size={16} aria-hidden="true" />
          <span><SuggestedPhrase phrase={phrase.label} query={query} /></span>
          <SuggestionContext context={phrase} />
          <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </div>)}
    </section>;
  const renderLeft = () => <aside className="live-search__facets" aria-label={translateText("Brendovi, kolekcije i filteri")}>
    {order.filter((kind) => groups[kind]?.length).map((kind) => <section className="live-search__group" key={kind} aria-label={translateText(titles[kind])}>
      <h3>{translateText(titles[kind])}</h3>
      {groups[kind].map((item) => <a key={item.id} href={localizePath(item.href)} className="live-search__suggestion" {...link(item.href)}>
        <span><strong>{translateText(item.label)}</strong><small>{translateText(departmentNames[item.detail] || item.detail)}</small></span><ArrowUpRight size={14} aria-hidden="true" />
      </a>)}
    </section>)}
    {hasQuery && data?.completions?.length > 0 && <section ref={refinementsRef} className="live-search__group">
      <h3>{translateText('Možda tražiš')}</h3>
      {data.completions.slice(0, completionCount).map(item => <button type="button" key={item.query}
        className="live-search__completion" title={item.query} {...option(() => onCorrect(item.query))}>
        <span>{item.label}</span><small>{item.count}</small><ArrowUpRight size={14} aria-hidden="true" />
      </button>)}
    </section>}
    <section className="live-search__group live-search__categories" aria-label={translateText("Odeljenja")}><h3>{translateText("Istražite odeljenja")}</h3><div>
      {categories.map((item) => <a key={item.href} href={localizePath(item.href)} className="live-search__category" {...link(item.href)}>{translateText(item.label)}<ArrowUpRight size={12} aria-hidden="true" /></a>)}
    </div></section>
  </aside>;
  const renderRight = () => <section ref={matchesRef} style={{ '--search-columns': columns }} className={`live-search__matches ${loading && data?.items?.length ? 'is-updating' : ''}`} aria-label={translateText("Artikli")}>
    {translateText(!hasQuery ? <div className="live-search__start"><span><Search size={28} aria-hidden="true" /></span><h2>{translateText("Pronađite baš ono što tražite.")}</h2><p>{translateText("Počnite da kucate model, brend ili osobine proizvoda.")}</p><small>{translateText("Na primer: ORIENT, ženski automatik ili srebrna narukvica.")}</small></div>
      : (loading || data?.needsAssistance) && !data?.items?.length ? <><div className="live-search__loading" role="status"><Search size={15} aria-hidden="true" />{translateText(" Tražimo najbolje rezultate…")}</div><div className="live-search__product-grid" aria-hidden="true">{translateText(Array.from({ length: previewCount }, (_, i) => <div className="live-search__skeleton" key={i}><span /><i /><i /></div>))}</div></>
        : error ? null : <>
          {loading && <div className="live-search__loading" role="status"><Search size={15} aria-hidden="true" />{translateText("Osvežavamo rezultate…")}</div>}
          {data?.appliedCorrection && <div className="live-search__feedback" role="status">{translateText("Prikazujemo rezultate za „")}{translateText(data.appliedCorrection.label || data.appliedCorrection.query)}“. <button type="button" className="live-search__correction" {...option(()=>onLiteral?.())}>{translateText("Traži originalni unos")}</button></div>}
          {noResults && <div className="live-search__feedback" role="status" aria-live="polite">
            <div className="live-search__empty"><PackageSearch size={22} aria-hidden="true" /><span>{translateText(data.message || 'Nema rezultata za ovu pretragu.')}</span></div>
            {data.relaxations?.length > 0 && <div className="live-search__corrections">
              {data.relaxations.map(item => <button type="button" key={item.query} className="live-search__correction"
                {...option(() => onSearch(item.query))}>
                {translateText('Ukloni uslov „{label}“', { label: translateText(item.label) })} ({item.count})
              </button>)}
            </div>}
            {data.corrections?.length > 0 && <div className="live-search__corrections"><span>{translateText("Da li ste mislili…?")}</span>{data.corrections.map((item) => <button type="button" key={item.query} className="live-search__correction" {...option(() => onCorrect(item.query))}>{translateText(item.label)}<ArrowUpRight size={14} aria-hidden="true" /></button>)}</div>}
          </div>}
          {products.length > 0 && <>
            <h3>{translateText(noResults ? 'Možda će vam se svideti' : 'Proizvodi')}</h3>
            <div className="live-search__product-grid">{products.map((product) => <SearchProductRow key={product.id} product={product} {...productLink(product)} />)}</div>
          </>}
          {similar.length > 0 && <><h3>{translateText("Slični rezultati")}</h3><div className="live-search__product-grid">{similar.map(({product,reason})=><div key={product.id}><SearchProductRow product={product} {...productLink(product)}/><small className="live-search__difference">{translateText(reason)}</small></div>)}</div></>}
        </>)}
  </section>;
  let left; let right;
  if (hasQuery && data?.intent === 'products') { right = renderRight(); left = renderLeft(); }
  else { left = renderLeft(); right = renderRight(); }
  const seeAllHref = searchResultsHref(query, literal, preferDepartment);
  return <>
    <div className="live-search__body" data-lenis-prevent>
      <h2 className="sr-only">{translateText("Pretraga proizvoda i odeljenja")}</h2>
      {error && <div className="live-search__error" role="alert">{translateText("Pretraga trenutno nije dostupna.")}<button type="button" onClick={retry}><RefreshCw size={14} />{translateText(" Pokušaj ponovo")}</button></div>}
      {suggestedQueries}
      <div className={`live-search__layout ${hasQuery ? '' : 'is-idle'}`}>{translateText(left)}{translateText(right)}</div>
    </div>
    <footer className="live-search__footer">
      <section className="live-search__history" aria-labelledby={`${idPrefix}-history`}>
        <div className="live-search__history-heading">
          <History size={15} aria-hidden="true" />
          <h3 id={`${idPrefix}-history`}>{translateText('Nedavne pretrage')}</h3>
        </div>
        {recent.length > 0 ? <div className="live-search__history-items">
          {recent.map(({ q }) => <div className="live-search__history-item" key={q}>
            <a {...searchLink(q, false)} title={q}>{q}</a>
            <button type="button" aria-label={translateText('Ukloni pretragu {query}', { query: q })}
              {...option(() => onForget(q), false)}><X size={13} aria-hidden="true" /></button>
          </div>)}
        </div> : preferencesAllowed
          ? <p>{translateText('Još nema sačuvanih pretraga.')}</p>
          : <button className="live-search__history-settings" type="button" {...option(onPrivacySettings, false)}>
            {translateText('Podesi lokalno pamćenje')}
          </button>}
        {recent.length > 0 && <button className="live-search__history-clear" type="button"
          {...option(() => onForget(), false)}>{translateText('Obriši sve')}</button>}
      </section>
      {hasQuery && data && !loading && !error && <a href={localizePath(seeAllHref)} className="live-search__all"
        {...link(seeAllHref, () => onSearch(query, literal))}>{translateText("Prikaži sve (")}{translateText(data.total)})<ArrowRight size={17} aria-hidden="true" /></a>}
    </footer>
  </>;
}
