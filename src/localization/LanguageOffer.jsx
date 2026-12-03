import { useCallback, useEffect, useRef, useState } from 'react';
import { useStorefront } from './StorefrontContext.jsx';
import { localizedPath } from './paths.js';

const key = 'daja:visit-language:';
export default function LanguageOffer({ anchorRef, mobile = false }) {
  const { t, language } = useStorefront();
  const [offer,setOffer] = useState(null);
  const panelRef = useRef(null);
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
  const close = useCallback(accept => {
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
  }, [offer]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    const onOutsideClick = event => {
      if (!panel.contains(event.target) && panel.getClientRects().length) close(false);
    };
    const onKeyDown = event => {
      if (event.key !== 'Escape' || !panel.getClientRects().length) return;
      if (panel.contains(document.activeElement)) anchorRef.current?.focus();
      close(false);
    };
    document.addEventListener('click', onOutsideClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onOutsideClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [anchorRef, close, language]);

  if (!['en','sr'].includes(offer) || offer === language) return null;
  return <aside ref={panelRef} className={'language-offer' + (mobile ? ' language-offer--mobile' : '')} aria-label={t('Jezik')}>
    <span>{t(offer === 'en'
      ? 'Link koji ste dobili vodi do stranice na engleskom.'
      : 'Link koji ste dobili vodi do stranice na srpskom.')}</span>
    <button type="button" onClick={() => close(true)}>{t(offer === 'en' ? 'Prikaži na engleskom' : 'Prikaži na srpskom')}</button>
  </aside>;
}
