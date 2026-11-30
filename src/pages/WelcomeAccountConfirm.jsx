import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Mail } from 'lucide-react';
import SEOHead from '../components/seo/SEOHead.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { useStorefront } from '../localization/StorefrontContext.jsx';
import { customerApi, novostiApi } from '../services/dajaPlatform.js';
import { isEmailLinkToken } from '../utils/emailErrors.js';

export default function WelcomeAccountConfirm({ token }) {
  const { t } = useStorefront();
  const { user, showAuth, refreshUser } = useAuth();
  const [browserKey] = useState(() => novostiApi.welcomeBrowserKey());
  const valid = isEmailLinkToken(token);
  const [status, setStatus] = useState(valid ? browserKey ? 'saving' : 'email' : 'invalid');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [passwordForm, setPasswordForm] = useState('closed');
  const initialRequest = useRef(null);
  const lastProof = useRef({ browserKey });

  function finish(data) {
    setResult(data);
    setStatus('success');
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }
  useEffect(() => {
    if (!valid || !browserKey) return;
    let active = true;
    initialRequest.current ??= novostiApi.confirmAccount(token, { browserKey });
    initialRequest.current.then(data => { if (active) finish(data); })
      .catch(err => { if (active) setStatus(err.code === 'WELCOME_SIGN_IN_REQUIRED' ? 'existing' : 'email'); });
    return () => { active = false; };
  }, [browserKey, valid, token]);

  async function confirmAddress(event) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get('email');
    await complete({ email });
  }
  async function complete(proof) {
    lastProof.current = proof;
    setStatus('saving');
    setError('');
    try { finish(await novostiApi.confirmAccount(token, proof)); }
    catch (err) { setError(err.message); setStatus(err.code === 'WELCOME_SIGN_IN_REQUIRED' ? 'existing' : 'email'); }
  }
  async function addPassword(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = fields.get('password');
    if (password !== fields.get('repeat')) { setError('Lozinke se ne podudaraju.'); return; }
    setError('');
    setPasswordForm('saving');
    try {
      await customerApi.updatePassword({ newPassword: password });
      setPasswordForm('saved');
      void refreshUser();
    } catch (err) { setError(err.message); setPasswordForm('open'); }
  }

  return <section className="reset-password-page">
    <SEOHead title={t('Verifikacija DajaShop naloga')} noIndex />
    <div className="reset-password-page__card">
      <div className="reset-password-page__icon" aria-hidden="true">{status === 'success' ? <CheckCircle2 /> : <Mail />}</div>
      <h1>{t(status === 'success' ? 'Email je potvrđen. Prijavljeni ste.' : status === 'invalid' ? 'Link nije važeći.' : status === 'existing' ? 'Prijavite se na postojeći nalog' : 'Verifikujte email')}</h1>
      {status === 'saving' && <p role="status">{t('Potvrđujemo email i prijavljujemo vas…')}</p>}
      {status === 'email' && <form onSubmit={confirmAddress} className="reset-password-page__form">
        <p>{t('Unesite adresu na koju je stigao ovaj link da potvrdite prijavu na taj nalog.')}</p>
        <label>{t('Email adresa')}<span className="reset-password-page__input"><input name="email" type="email" autoComplete="email" maxLength={240} required /></span></label>
        <button className="reset-password-page__button">{t('Verifikuj email i prijavi me')}</button>
      </form>}
      {status === 'existing' && <>
        <p>{t('Adresa pripada postojećem nalogu. Prijavite se dosadašnjim načinom, pa završite potvrdu na ovoj stranici.')}</p>
        {user && <button className="reset-password-page__button" onClick={() => complete(lastProof.current)}>{t('Završi potvrdu')}</button>}
        <button className={user ? 'reset-password-page__secondary' : 'reset-password-page__button'} onClick={() => showAuth('login')}>{t('Prijavi se')}</button>
      </>}
      {status === 'success' && <>
        {result.kodDobrodoslice && <p className="reset-password-page__copy">{t('Vaš kupon za prvu porudžbinu')} · <strong>{result.kodDobrodoslice}</strong></p>}
        <p>{t('Sledeći put se možete prijaviti kodom koji ćemo poslati na vaš email.')}</p>
        {result.user?.emailLogin && !result.user.hasPassword && (passwordForm === 'saved'
          ? <p role="status">{t('Lozinka je sačuvana. Možete se prijaviti i lozinkom.')}</p>
          : passwordForm === 'closed'
          ? <button className="reset-password-page__secondary" onClick={() => setPasswordForm('open')}>{t('Dodaj lozinku (opciono)')}</button>
          : <form className="reset-password-page__form" onSubmit={addPassword}>
            <p>{t('Nova lozinka mora imati najmanje 8 karaktera, jedno veliko slovo i jedan broj.')}</p>
            <label>{t('Nova lozinka')}<span className="reset-password-page__input"><input name="password" type="password" pattern="(?=.*[A-Z])(?=.*[0-9]).{8,}" maxLength={240} autoComplete="new-password" required /></span></label>
            <label>{t('Ponovite novu lozinku')}<span className="reset-password-page__input"><input name="repeat" type="password" maxLength={240} autoComplete="new-password" required /></span></label>
            <button className="reset-password-page__button" disabled={passwordForm === 'saving'}>{t('Sačuvaj lozinku')}</button>
          </form>)}
        <Link className="reset-password-page__button" to="/cart">{t('Otvori korpu')}</Link>
      </>}
      {error && <p role="alert">{t(error)}</p>}
      {['email','invalid'].includes(status) && <Link className="reset-password-page__secondary" to="/#novosti">{t('Zatraži novi link')}</Link>}
    </div>
  </section>;
}
