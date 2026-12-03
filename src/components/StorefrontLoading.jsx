import { useStorefront } from '../localization/StorefrontContext.jsx';
import './StorefrontLoading.css';

export function CartLoading({ checkout = false, failed = false, retry }) {
  const { t } = useStorefront();
  return <section className="container cart-loading" role="status" aria-label={t(failed ? 'Korpa trenutno nije dostupna.' : 'Učitavanje…')} aria-busy={!failed}>
    <h1>{t(checkout ? 'Završite kupovinu' : 'Vaša korpa')}</h1>
    {checkout && <div className="cart-loading-steps">{['Podaci','Adresa','Potvrda'].map(step => <span key={step}>{t(step)}</span>)}</div>}
    {failed ? <p>{t('Korpa trenutno nije dostupna.')} <button type="button" className="btn" onClick={retry}>{t('Pokušaj ponovo')}</button></p>
      : <div className="cart-loading-row" aria-hidden="true"><i/><span/><b/></div>}
  </section>;
}
