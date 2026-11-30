import { useStorefront } from '../localization/StorefrontContext.jsx';
import { useCallback, useEffect, useState } from 'react';
import { useEmailLinkRequest } from '../hooks/useEmailLinkRequest.js';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Mail, Loader2 } from 'lucide-react';
import { novostiApi, productAlertsApi, productAlertSubscriptions } from '../services/dajaPlatform.js';
import { isEmailLinkToken, isInvalidEmailLink } from '../utils/emailErrors.js';
import SEOHead from '../components/seo/SEOHead.jsx';
import WelcomeAccountConfirm from './WelcomeAccountConfirm.jsx';
import './ResetPassword.css';

export default function NewsletterConfirm({ productAlert = false }) {
  const { hash } = useLocation();
  const token = new URLSearchParams(hash.slice(1)).get('welcome');
  if (!productAlert && token) return <WelcomeAccountConfirm key={token} token={token} />;
  return <SubscriptionConfirm productAlert={productAlert} />;
}

function SubscriptionConfirm({ productAlert }) {
  const { t: translateText } = useStorefront();

  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const validToken = isEmailLinkToken(token);
  const scope = `${productAlert ? 'product' : 'newsletter'}:${token}`;
  const beginRequest = useEmailLinkRequest(scope);
  const [status, setStatus] = useState(validToken ? (productAlert ? 'ready' : 'saving') : 'error');
  const [error, setError] = useState('Link za potvrdu nije potpun. Zatražite novu prijavu.');
  const [active, setActive] = useState(true);
  const [welcomeCode, setWelcomeCode] = useState(null);
  const confirm = useCallback(async () => {
    const request = beginRequest();
    if (!request) return;
    setStatus('saving');
    try {
      if (productAlert) {
        const result = await productAlertsApi.confirm(token);
        if (!request.isCurrent()) return;
        productAlertSubscriptions.saveContact({ managementToken: result.managementToken, maskedEmail: result.maskedEmail });
        setActive(result.active !== false);
        if (result.active !== false) productAlertSubscriptions.markSubscribed(result.productId, result.variantId, result.type);
        else productAlertSubscriptions.markUnsubscribed(result.productId, result.variantId, result.type);
        window.dispatchEvent(new Event('daja:product-alerts-changed'));
      } else {
        const result = await novostiApi.confirm(token, { isCurrent: request.isCurrent });
        if (!request.isCurrent()) return;
        setWelcomeCode(result?.kodDobrodoslice || null);
      }
      setStatus('success');
    } catch (requestError) {
      if (!request.isCurrent()) return;
      setError(requestError.message || 'Potvrda trenutno nije uspela. Pokušajte ponovo.');
      setStatus(isInvalidEmailLink(requestError) ? 'error' : 'retry');
    } finally { request.finish(); }
  }, [beginRequest, productAlert, token]);
  useEffect(() => {
    setStatus(validToken ? (productAlert ? 'ready' : 'saving') : 'error');
    setError(productAlert
      ? 'Link za potvrdu nije potpun ili nije važeći. Zatražite novu prijavu.'
      : 'Link nije važeći. Zatražite novi verifikacioni link.');
    setActive(true);
    setWelcomeCode(null);
    if (validToken && !productAlert) void confirm();
  }, [confirm, validToken, productAlert]);
  return <section className="reset-password-page" aria-live="polite" aria-busy={status === 'saving'}>
    <SEOHead title={translateText(productAlert ? 'Potvrda obaveštenja' : 'Potvrda email adrese')} noIndex={true} />
    <div className="reset-password-page__card">
      <div className="reset-password-page__icon" aria-hidden="true">{status === 'success' ? <CheckCircle2 size={28} /> : <Mail size={28} />}</div>
      <p className="reset-password-page__eyebrow">{translateText("DajaShop ")}{translateText(productAlert ? 'obaveštenja' : 'novosti')}</p>
      <h1>{translateText(status === 'success'
        ? productAlert ? 'Vaša potvrda je sačuvana.' : 'Email adresa je potvrđena.'
        : status === 'error' ? 'Link nije važeći.'
        : productAlert ? 'Potvrdite obaveštenje za artikal.' : 'Potvrda email adrese')}</h1>
      <p className="reset-password-page__copy">{translateText(status === 'success'
        ? productAlert ? active ? 'Obaveštenje je uključeno. Odjava je dostupna u svakoj poruci.' : 'Obaveštenje je već isključeno ili više nije potrebno. Nova prijava je dostupna na stranici artikla.'
          : welcomeCode ? 'Prijavite se na DajaShop nalog sa ovom potvrđenom email adresom da biste iskoristili kupon.' : 'Popust dobrodošlice dostupan je na prvu porudžbinu dok je ponuda aktivna.'
        : ['error', 'retry'].includes(status) ? error : productAlert ? 'Klikom na dugme aktivirate traženo obaveštenje za artikal na ovoj email adresi.' : 'Proveravamo verifikacioni link...')}</p>
      {status === 'success' && !productAlert && welcomeCode && (
        <>
          <p className="reset-password-page__copy">
            <strong>{translateText('10% na prvu porudžbinu')} · {welcomeCode}</strong>
          </p>
          <Link className="reset-password-page__button" to="/cart">{translateText('Otvori korpu')}</Link>
        </>
      )}
      {['ready', 'retry', 'saving'].includes(status) && <button className="reset-password-page__button" onClick={confirm} disabled={status === 'saving'}>{translateText(status === 'saving' ? <><Loader2 size={18} />{translateText(" Potvrđujemo…")}</> : status === 'retry' ? 'Pokušaj ponovo' : 'Potvrdi prijavu')}</button>}
      {!productAlert && status === 'error'
        ? <a className="reset-password-page__secondary" href="/#novosti">{translateText('Zatraži novi link')}</a>
        : <Link className="reset-password-page__secondary" to="/">{translateText("Nazad na DajaShop")}</Link>}
    </div>
  </section>;
}
