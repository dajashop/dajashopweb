import { useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import '../pages/Catalog.css';
import { useStorefront } from '../localization/StorefrontContext.jsx';
import Breadcrumbs from './Breadcrumbs.jsx';
import Filters from './Filters.jsx';
import FilterDrawer from './FilterDrawer.jsx';

export default function CatalogListingLayout({
  trail, title, chips, onClear, clearLabel = 'Obriši sve', description, notice, summary, sort, sortOptions, onSort,
  filterProps, filterCount, scrollKey, children,
}) {
  const sortId = useId();
  const { t } = useStorefront();
  const [endSlot, setEndSlot] = useState(null);
  const endMarker = useRef(null);
  return (
    <div className="catalog-layout lg:grid lg:grid-cols-[260px_1fr] lg:gap-8 items-start">
      <aside className="sidebar-filters hidden lg:block sticky top-24">
        <Filters {...filterProps} />
      </aside>
      <div className="catalog-main min-w-0">
        <div className="mb-3 lg:mb-6">
          <div className="flex justify-between items-center mb-4 gap-4 flex-wrap">
            <Breadcrumbs trail={trail} />
          </div>
          <div className="catalog__toprow mt-4 pb-4 border-b border-(--color-border) relative min-h-[40px]">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <h1 className="catalog__title text-2xl font-bold text-text mr-2 whitespace-nowrap">{title}</h1>
              {!chips.length && <span className="catalog__pill catalog__pill--ghost">{t('Svi proizvodi')}</span>}
              {chips.map(chip => (
                <button type="button" key={chip.id} onClick={chip.remove} className="catalog__pill" title={t('Ukloni filter')}>
                  {chip.label}<X size={13} className="catalog__pill-x" />
                </button>
              ))}
              {onClear && <button type="button" onClick={onClear} className="catalog__pill catalog__pill--danger">{t(clearLabel)}</button>}
            </div>
          </div>
          {description && <p className="catalog__description">{description}</p>}
          {notice}
          <div className="catalog__subrow">
            <div className="catalog__showing">{summary}</div>
            <div className="catalog__sort-block">
              <span className="catalog__sort-label">{t('Sortiraj')}</span>
              <div className="catalog__sort relative">
                <select id={sortId} name="sort" value={sort} onChange={event => onSort(event.target.value)} aria-label={t('Sortiraj')}
                  className="catalog__sort-select text-sm font-semibold text-text bg-white border border-(--color-border) rounded-full pl-3 pr-9 py-1.5 shadow-[0_6px_20px_rgba(0,0,0,0.05)] hover:-translate-y-[1px] transition-transform duration-150 focus:outline-none focus:ring-2 focus:ring-primary/40">
                  {sortOptions.map(option => <option key={option.value} value={option.value}>{t(option.label)}</option>)}
                </select>
                <span className="catalog__sort-chevron" aria-hidden="true">▾</span>
              </div>
            </div>
          </div>
          <div className="catalog-mobile-trigger">
            <FilterDrawer {...filterProps} count={filterCount} endSlot={endSlot} endMarker={endMarker} scrollKey={scrollKey} />
          </div>
        </div>
        {children}
        <div ref={endMarker} className="catalog-filter-end" aria-hidden="true" />
        <div ref={setEndSlot} className="catalog-filter-dock" />
      </div>
    </div>
  );
}
