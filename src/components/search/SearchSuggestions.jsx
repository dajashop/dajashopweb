import ProgressiveImage from '../ui/ProgressiveImage.jsx';
import { useStorefront } from '../../localization/StorefrontContext.jsx';
import { ArrowRight, ArrowUpRight, Clock, Search, Watch, X } from 'lucide-react';
import { forgetSearch } from '../../services/recentSearches.js';
import { searchDepartments, searchHref, searchProductHref } from '../../utils/searchLinks.js';

export function SearchProductRow({ product, ...props }) {
  const { t, money, localizePath } = useStorefront();
  const price = money(product.salePrice ?? product.price);
  return (
    <a href={localizePath(searchProductHref(product))} className="live-search__product" {...props}>
      <span className="live-search__thumbnail">
        {product.thumbnailUrl || product.image ? (
          <ProgressiveImage
            src={product.thumbnailUrl || product.image}
            alt=""
            loading="eager"
            decoding="async"
          />
        ) : (
          <Watch size={24} aria-hidden="true" />
        )}
      </span>
      <span className="live-search__product-info">
        {product.brand && <small>{product.brand}</small>}
        <strong>{product.name}</strong>
        <span className="live-search__price">{price}</span>
        {product.isVisible === false && <small>{t('Proizvod je sakriven')}</small>}
        {!product.inStock && <small>{t('Nema na stanju')}</small>}
      </span>
    </a>
  );
}

export default function SearchSuggestions({
  data,
  loading,
  error,
  retry,
  query,
  onNavigate,
  onCorrect,
  onLiteral,
  literal,
  active,
  onActive,
  idPrefix,
  recent,
  department,
}) {
  const { t, localizePath } = useStorefront();
  const hasQuery = query.trim().length >= 2;
  let index = 0;
  const option = (action) => {
    const position = index++;
    return {
      id: `${idPrefix}-option-${position}`,
      role: 'option',
      tabIndex: -1,
      'data-search-index': position,
      'aria-selected': active === position,
      'aria-disabled': (hasQuery && loading) || undefined,
      onMouseEnter: () => onActive(position),
      onClick: (event) => {
        if (
          event.currentTarget.tagName === 'A' &&
          (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
        )
          return;
        event.preventDefault();
        if (!hasQuery || !loading) action();
      },
    };
  };
  const link = (href, text) => option(() => onNavigate(href, text));
  if (!hasQuery)
    return (
      <div className="live-search__body search-start" data-lenis-prevent>
        {recent.length ? (
          <>
            <div className="search-start__heading">
              <h3>{t('Nedavne pretrage')}</h3>
              <button type="button" onClick={() => forgetSearch()}>
                {t('Obriši sve')}
              </button>
            </div>
            {recent.map(({ q }) => (
              <div className="search-start__recent" key={q}>
                <button type="button" {...option(() => onNavigate(searchHref(q, department), q))}>
                  <Clock size={16} />
                  {q}
                </button>
                <button
                  type="button"
                  aria-label={t('Ukloni pretragu {query}', { query: q })}
                  onClick={() => forgetSearch(q)}
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </>
        ) : (
          <div className="search-start__shortcuts">
            {searchDepartments.map((item) => (
              <a key={item.id} href={localizePath(item.path)} {...link(item.path)}>
                {t(item.label)}
                <ArrowUpRight size={15} />
              </a>
            ))}
          </div>
        )}
      </div>
    );
  const goQuery = (value) => onNavigate(searchHref(value, department), value);
  const groups = data?.groups || {};
  const kinds =
    data?.intent === 'collections'
      ? ['collections', 'brands', 'attributes']
      : ['brands', 'collections', 'attributes'];
  const titles = { brands: 'Brendovi', collections: 'Kolekcije', attributes: 'Osobine i funkcije' };
  const seeAll = searchHref(query, department, literal);
  const suggestions = () => (
    <div className="search-matches__suggestions">
      {kinds.map((kind) =>
        groups[kind]?.length ? (
          <section key={kind}>
            <h3>{t(titles[kind])}</h3>
            {groups[kind].map((item) => (
              <a
                key={item.id}
                className="live-search__suggestion"
                href={localizePath(item.href)}
                {...link(item.href, item.label)}
              >
                <span>{t(item.label)}</span>
                <ArrowUpRight size={15} />
              </a>
            ))}
          </section>
        ) : null,
      )}
      {Boolean(data?.completions?.length) && (
        <section>
          <h3>{t('Nastavi pretragu')}</h3>
          {data.completions.map((item) => (
            <button
              className="live-search__completion"
              type="button"
              key={item.query}
              {...option(() => goQuery(item.query))}
            >
              <Search size={14} />
              <span>{t(item.label)}</span>
              <small>{item.count}</small>
            </button>
          ))}
        </section>
      )}
    </div>
  );
  return (
    <>
      <div className="live-search__body search-matches" data-lenis-prevent>
        <span className="sr-only" role="status" aria-live="polite">
          {!loading && data ? t('{count} rezultata', { count: data.total }) : ''}
        </span>
        {error ? (
          <div className="live-search__error" role="alert">
            {t('Pretraga trenutno nije dostupna.')}
            <button type="button" onClick={retry}>
              {t('Pokušaj ponovo')}
            </button>
          </div>
        ) : (
          <>
            {loading && !data && (
              <div className="live-search__loading" role="status">
                {t('Pretraživanje…')}
              </div>
            )}
            {data?.appliedCorrection && (
              <div className="live-search__feedback">
                {t('Rezultati za {query}', { query: data.appliedCorrection.label })}
                <button type="button" {...option(onLiteral)}>
                  {t('Traži originalni unos')}
                </button>
              </div>
            )}
            {data?.total === 0 && !loading && (
              <div className="live-search__feedback">
                <p>{t(data.message || 'Nema rezultata za ovu pretragu.')}</p>
                {data.corrections?.map((item) => (
                  <button key={item.query} type="button" {...option(() => onCorrect(item.query))}>
                    {t('Da li ste mislili…?')} {item.label}
                  </button>
                ))}
                {data.relaxations?.map((item) => (
                  <button key={item.label} type="button" {...option(() => goQuery(item.query))}>
                    {t('Ukloni uslov')} · {t(item.label)} ({item.count})
                  </button>
                ))}
              </div>
            )}
            {Boolean(data?.conditions?.length) && (
              <div className="live-search__conditions">
                {data.conditions.map((condition) => (
                  <button
                    key={condition.id}
                    type="button"
                    {...option(() => onCorrect(condition.query))}
                    aria-label={t('Ukloni uslov') + ' · ' + t(condition.label)}
                  >
                    {t(condition.label)}
                    <X size={12} />
                  </button>
                ))}
              </div>
            )}
            {!loading && data?.total === 0 && !data.corrections?.length && !data.relaxations?.length && (
              <div className="search-start__shortcuts">
                {searchDepartments
                  .filter((item) => !department || item.id === department)
                  .map((item) => (
                    <a key={item.id} href={localizePath(item.path)} {...link(item.path)}>
                      {t(item.label)}
                      <ArrowUpRight size={15} />
                    </a>
                  ))}
              </div>
            )}
            {suggestions()}
            {Boolean(data?.items?.length) && (
              <section>
                <h3>{t('Proizvodi')}</h3>
                <div className="live-search__product-grid">
                  {data.items.map((p) => (
                    <SearchProductRow key={p.id} product={p} {...link(searchProductHref(p), query)} />
                  ))}
                </div>
              </section>
            )}
            {Boolean(data?.similar?.length) && (
              <section>
                <h3>{t('Slični rezultati')}</h3>
                {data.similar.map(({ product, reason }) => (
                  <div key={product.id}>
                    <SearchProductRow product={product} {...link(searchProductHref(product), query)} />
                    <small>{t(reason)}</small>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </div>
      {data && !error && !loading && (
        <footer className="live-search__footer">
          <a className="live-search__all" href={localizePath(seeAll)} {...link(seeAll, query)}>
            {t('Prikaži sve')} ({data.total})<ArrowRight size={16} />
          </a>
        </footer>
      )}
    </>
  );
}
