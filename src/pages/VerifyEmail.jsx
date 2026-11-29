import { useStorefront } from '../localization/StorefrontContext.jsx';
import { isEmailLinkToken, isInvalidEmailLink } from '../utils/emailErrors.js';
import { useEmailLinkRequest } from '../hooks/useEmailLinkRequest.js';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Hourglass,
  Loader2,
  RefreshCw,
  ShoppingBag,
} from 'lucide-react';
import { authApi, customerApi } from '../services/dajaPlatform';
import { useAuth } from '../hooks/useAuth.js';
import SEOHead from '../components/seo/SEOHead.jsx';
import successDesktop from '../assets/verify-success-desktop.svg';
import successMobile from '../assets/verify-success-mobile.svg';
import expiredDesktop from '../assets/verify-expired-desktop.svg';
import expiredMobile from '../assets/verify-expired-mobile.svg';
import './VerifyEmail.css';

export default function VerifyEmail() {
  const { t: translateText } = useStorefront();

  const [searchParams] = useSearchParams();
  const { user, showAuth } = useAuth();
  const [status, setStatus] = useState('loading');
  const [message, setMessage] = useState('Proveravamo verifikacioni link...');
  const [retry, setRetry] = useState(0);
  const [resendState, setResendState] = useState('idle');
  const verificationToken = searchParams.get('token');
  const beginRequest = useEmailLinkRequest(verificationToken);
  const verification = useRef(null);

  useEffect(() => {
    setResendState('idle');
    if (!isEmailLinkToken(verificationToken)) {
      setStatus('error');
      setMessage('Link nije potpun. Zatražite novi link za verifikaciju.');
      return;
    }

    let cancelled = false;
    setStatus('loading');
    if (verification.current?.token !== verificationToken || verification.current.retry !== retry) {
      verification.current = { token: verificationToken, retry, promise: authApi.verifyEmail(verificationToken) };
    }
    verification.current.promise
      .then(() => {
        if (cancelled) return;
        setStatus('success');
        setMessage('Vaša email adresa je uspešno potvrđena. Srećna kupovina!');
      })
      .catch((error) => {
        if (cancelled) return;
        const invalid = isInvalidEmailLink(error);
        setStatus(invalid ? 'error' : 'retry');
        setMessage(invalid ? 'Verifikacioni link više nije važeći. Zatražite novi link.' : 'Provera trenutno nije uspela. Pokušajte ponovo kada veza bude dostupna.');
      });
    return () => { cancelled = true; };
  }, [verificationToken, retry]);

  useEffect(() => {
    if (resendState !== 'sent') return undefined;
    const timer = window.setTimeout(() => setResendState('idle'), 5 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [resendState]);

  const isLoading = status === 'loading';
  const isSuccess = status === 'success';
  const illustration = isSuccess
    ? { desktop: successDesktop, mobile: successMobile }
    : { desktop: expiredDesktop, mobile: expiredMobile };

  async function requestNewLink() {
    if (!user) {
      showAuth('login');
      return;
    }
    const request = beginRequest();
    if (!request) return;
    setResendState('loading');
    try {
      const response = await customerApi.requestEmailVerification();
      if (!request.isCurrent()) return;
      setResendState(response?.status === 'already_verified' ? 'verified' : 'sent');
    } catch (error) {
      if (!request.isCurrent()) return;
      setResendState('failed');
    } finally { request.finish(); }
  }

  return (
    <section className={`verify-email-page verify-email-page--${status}`} aria-live="polite">
      <SEOHead title={translateText("Potvrda email adrese")} noIndex={true} />
      <div className="verify-email-page__waves" aria-hidden="true" />
      <div className="verify-email-page__dots verify-email-page__dots--left" aria-hidden="true" />
      <div className="verify-email-page__dots verify-email-page__dots--right" aria-hidden="true" />

      <div className="verify-email-page__content">
        <div className="verify-email-page__visual" aria-hidden="true">
          <picture>
            <source media="(max-width: 700px)" srcSet={illustration.mobile} />
            <img src={illustration.desktop} alt="" />
          </picture>
        </div>
        <div className="verify-email-page__message">
          {translateText(isLoading ? (
            <p className="verify-email-page__eyebrow"><Loader2 size={14} className="animate-spin" />{translateText(" Proveravamo link")}</p>
          ) : isSuccess ? (
            <p className="verify-email-page__eyebrow verify-email-page__eyebrow--success"><CheckCircle2 size={14} />{translateText(" Verifikacija uspešna")}</p>
          ) : (
            <p className="verify-email-page__eyebrow verify-email-page__eyebrow--error"><Hourglass size={14} /> {translateText(status === 'retry' ? 'Provera nije uspela' : 'Link je istekao')}</p>
          ))}
          <h1>{translateText(isLoading ? 'Potvrda je u toku' : isSuccess ? 'Vaša email adresa je uspešno verifikovana!' : status === 'retry' ? 'Pokušajte proveru ponovo' : 'Verifikacioni link je istekao')}</h1>
          <p className="verify-email-page__description">{translateText(message)}</p>

          {!isLoading && (
            <div className="verify-email-page__actions">
              {translateText(isSuccess ? (
                <Link to="/catalog" className="verify-email-page__primary"><ShoppingBag size={18} />{translateText(" Pronađi svoj sat ")}<ArrowRight size={17} /></Link>
              ) : status === 'retry' ? (
                <button type="button" className="verify-email-page__primary" onClick={() => setRetry(value => value + 1)}><RefreshCw size={18} />{translateText(" Pokušaj ponovo")}</button>
              ) : (
                <button type="button" className="verify-email-page__primary" onClick={requestNewLink} disabled={resendState === 'loading' || resendState === 'sent' || resendState === 'verified'}>
                  {translateText(resendState === 'loading' ? <Loader2 size={18} className="animate-spin" /> : resendState === 'sent' || resendState === 'verified' ? <CheckCircle2 size={18} /> : <RefreshCw size={18} />)}
                  {translateText(resendState === 'sent' ? 'Proverite email' : resendState === 'verified' ? 'Email je već potvrđen' : 'Pošalji novi link')}
                </button>
              ))}
              <Link to="/" className="verify-email-page__secondary">{translateText(isSuccess ? 'Nazad na početnu' : 'Idi na početnu stranu')} <ArrowRight size={17} /></Link>
              {resendState === 'sent' && <p className="verify-email-page__notice">{translateText("Proverite prijemno sanduče i neželjenu poštu. Novi link možete zatražiti za pet minuta.")}</p>}
              {resendState === 'failed' && <p className="verify-email-page__notice">{translateText("Slanje nije uspelo. Pokušajte ponovo za trenutak.")}</p>}
              {resendState === 'verified' && <p className="verify-email-page__notice">{translateText("Vaša email adresa je već verifikovana.")}</p>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
