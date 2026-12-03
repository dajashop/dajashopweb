import { useEffect, useState } from 'react';
import { useStorefront } from './StorefrontContext.jsx';
import { localizedPath } from './paths.js';

const key = 'daja:visit-language:';
export default function LanguageOffer({ mobile = false }) {
  const { t, language } = useStorefront();
  const [offer,setOffer] = useState(null);
  useEffect(() => {
    const sync = () => {
      try { setOffer(sessionStorage.getItem(key + 'offer')); } catch { setOffer(null); }
    };
    sync();
    window.addEventListener('daja:language-offer',sync);
    window.addEventListener('pageshow',sync);
    return () => {
      window.removeEventListener('daja:language-offer',sync);
      window.removeEventListener('pageshow',sync);
    };
  }, []);
  if (!['en','sr'].includes(offer) || offer === language) return null;
  const close = accept => {
    try {
      sessionStorage.setItem(key + (accept ? 'choice' : 'closed-' + offer), accept ? offer : '1');
      sessionStorage.removeItem(key + 'offer');
    } catch { /* Storage may have been disabled during this visit. */ }
    setOffer(null);
    window.dispatchEvent(new Event('daja:language-offer'));
    if (accept) {
      const { pathname,search,hash } = window.location;
      window.location.assign(localizedPath(pathname + search + hash, offer));
    }
  };
  return <aside className={'language-offer' + (mobile ? ' language-offer--mobile' : '')} aria-label={t('Jezik')}>
    <span>{t(offer === 'en' ? 'Ovaj link je na engleskom.' : 'Ovaj link je na srpskom.')}</span>
    <button type="button" onClick={() => close(true)}>{t(offer === 'en' ? 'Prikaži na engleskom' : 'Prikaži na srpskom')}</button>
    <button type="button" className="language-offer__close" aria-label={t('Zatvori')} onClick={() => close(false)}>×</button>
  </aside>;
}
