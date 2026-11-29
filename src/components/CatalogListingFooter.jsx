import { useStorefront } from '../localization/StorefrontContext.jsx';
import Pagination from './Pagination.jsx';

export default function CatalogListingFooter({ page, total, perPage, count, getPageUrl, hidden, footerRef, offset = (page - 1) * perPage }) {
  const { t, locale } = useStorefront();
  const format = new Intl.NumberFormat(locale).format;
  return (
    <div ref={footerRef} className="catalog__footer" data-catalog-page-end hidden={hidden}>
      <div className="catalog__pagination">
        <Pagination page={page} total={total} perPage={perPage} getPageUrl={getPageUrl} />
      </div>
      <p className="catalog__page-count">{t('Prikazano {from}–{to} od ukupno {total} proizvoda · {count} na stranici', {
        from: format(count ? offset + 1 : 0), to: format(count ? offset + count : 0),
        total: format(total), count: format(count),
      })}</p>
    </div>
  );
}
