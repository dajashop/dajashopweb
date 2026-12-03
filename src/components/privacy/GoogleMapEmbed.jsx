import { useStorefront } from '../../localization/StorefrontContext.jsx';
import { useEffect, useRef, useState } from 'react';
import { MapPinned } from 'lucide-react';
import { useConsent } from '../../context/ConsentContext.jsx';
import { getShopMapEmbedUrl, SHOP_GOOGLE_MAPS_URL } from '../../services/googleMaps.js';
import './GoogleMapEmbed.css';

export default function GoogleMapEmbed({ title, className = '', ...iframeProps }) {
  const { t: translateText } = useStorefront();

  const { googleAllowed, requestGooglePermission } = useConsent();
  const [requesting, setRequesting] = useState(false);
  const [visible, setVisible] = useState(false);
  const placeholder = useRef(null);
  useEffect(() => {
    if (!googleAllowed) { setVisible(false); return; }
    if (!placeholder.current || visible || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    });
    observer.observe(placeholder.current);
    return () => observer.disconnect();
  }, [googleAllowed, visible]);

  const allowGoogle = async () => {
    setRequesting(true);
    try {
      await requestGooglePermission({ force: true });
    } finally {
      setRequesting(false);
    }
  };

  const src = getShopMapEmbedUrl();
  if (!src) {
    return <a href={SHOP_GOOGLE_MAPS_URL} target="_blank" rel="noopener noreferrer">{translateText("Otvorite mapu ")}</a>;
  }

  if (!googleAllowed) {
    return (
      <div className={`google-map-consent-placeholder ${className}`.trim()}>
        <div className="google-map-consent-icon" aria-hidden="true">
          <MapPinned size={22} />
        </div>
        <div className="google-map-consent-copy">
          <strong>{translateText("Prikaz mape je isključen")}</strong>
          <p>{translateText("Dozvolite funkcionalne usluge da biste videli lokaciju prodavnice.")}</p>
        </div>
        <button type="button" onClick={() => void allowGoogle()} disabled={requesting}>
          {translateText(requesting ? 'Otvaramo izbor…' : 'Prikaži mapu')}
        </button>
      </div>
    );
  }

  if (!visible) return <div ref={placeholder} className={`google-map-consent-placeholder ${className}`}>
    <button type="button" onClick={() => setVisible(true)}>{translateText('Učitaj mapu')}</button>
  </div>;
  return <iframe className={className} title={translateText(title)} src={src} {...iframeProps} />;
}
