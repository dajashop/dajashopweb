import { Link } from 'react-router-dom';
import { useStorefront } from '../localization/StorefrontContext.jsx';
import './StorefrontLoading.css';

export function CartLoading({ checkout = false, empty = false, failed = false, retry }) {
  const { t } = useStorefront();
  const status = failed ? 'Korpa trenutno nije dostupna.' : empty ? 'Korpa je prazna' : 'Učitavanje…';
  return <section className={checkout ? 'cart-loading checkout-cart-status' : 'container cart-loading'} role="status" aria-label={t(status)} aria-busy={!failed && !empty}>
    <h1>{t(checkout ? 'Završite kupovinu' : 'Vaša korpa')}</h1>
    {checkout && <div className="cart-loading-steps">{['Podaci','Adresa','Potvrda'].map(step => <span key={step}>{t(step)}</span>)}</div>}
    {failed ? <p>{t(status)} <button type="button" className="btn" onClick={retry}>{t('Pokušaj ponovo')}</button></p>
      : empty ? <div className="checkout-empty-cart"><p>{t(status)}</p><Link to="/catalog">{t('Nastavi kupovinu')}</Link></div>
      : <div className="cart-loading-row" aria-hidden="true"><i/><span/><b/></div>}
  </section>;
}
