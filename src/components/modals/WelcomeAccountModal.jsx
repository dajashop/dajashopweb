import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useStorefront } from '../../localization/StorefrontContext.jsx';
import { novostiApi } from '../../services/dajaPlatform.js';
import './WelcomeAccountModal.css';

export default function WelcomeAccountModal({ user, initialEmail, onClose }) {
  const { t, localizePath } = useStorefront();
  const dialog = useRef(null);
  const [status, setStatus] = useState('ready');
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (status === 'sending') return;
    const fields = new FormData(event.currentTarget);
    const email = fields.get('email').trim();
    setStatus('sending');
    setError('');
    try {
      await novostiApi.requestAccount({ email, firstName: fields.get('firstName').trim(), lastName: fields.get('lastName').trim() });
      setSentTo(email);
      setStatus('sent');
    } catch (err) {
      setError(err.message || 'Slanje nije uspelo. Pokušajte ponovo.');
      setStatus('ready');
    }
  }
  return <dialog ref={dialog} className="welcome-account" aria-labelledby="welcome-account-title" onCancel={onClose} data-lenis-prevent>
    <button className="welcome-account__close" type="button" onClick={onClose} aria-label={t('Zatvori')}><X size={20} /></button>
    {status === 'sent' ? <>
      <h2 id="welcome-account-title">{t('Proverite email')}</h2>
      <p role="status">{t('U poruci na adresi')} <strong>{sentTo}</strong> {t('kliknite na „Verifikuj email“ da se prijavite i aktivirate kupon za prvu porudžbinu.')}</p>
      <button className="welcome-account__submit" type="button" onClick={onClose}>{t('Zatvori')}</button>
    </> : <>
      <h2 id="welcome-account-title">{t('10% na prvu porudžbinu')}</h2>
      <p>{t('Prijavom pravite DajaShop nalog i prihvatate email novosti i ponude. Ako već imate nalog, koristićemo isti.')}</p>
      <form onSubmit={submit}>
        <div className="welcome-account__names">
          <label>{t('Ime')}<input name="firstName" autoComplete="given-name" defaultValue={user?.firstName || ''} required maxLength={100} pattern={'.*\\S.*'} /></label>
          <label>{t('Prezime')}<input name="lastName" autoComplete="family-name" defaultValue={user?.lastName || ''} required maxLength={100} pattern={'.*\\S.*'} /></label>
        </div>
        <label>{t('Email adresa')}<input name="email" type="email" autoComplete="email" defaultValue={initialEmail ?? user?.email ?? ''} required maxLength={240} /></label>
        <p>{t('Poslaćemo vam mejl dobrodošlice. Klikom potvrđujete adresu i prijavljujete se bez lozinke.')}</p>
        {error && <p role="alert">{t(error)}</p>}
        <button className="welcome-account__submit" disabled={status === 'sending'}>{t(status === 'sending' ? 'Slanje...' : 'Pošalji mi kupon')}</button>
        <small>{t('Odjava od novosti dostupna je u svakoj poruci.')} <a href={localizePath('/privacy')}>{t('Politika privatnosti')}</a></small>
      </form>
    </>}
  </dialog>;
}
