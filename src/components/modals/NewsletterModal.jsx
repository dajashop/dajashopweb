import { useStorefront } from '../../localization/StorefrontContext.jsx';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import './NewsletterModal.css';
import NotificationChannelPicker from '../NotificationChannelPicker.jsx';
import { useConsent } from '../../context/ConsentContext.jsx';
import { readStoredValue, writeStoredValue } from '../../services/consentStorage.js';

export default function NewsletterModal({ onSignup }) {
  const { t: translateText, localizePath } = useStorefront();

  const { preferencesAllowed } = useConsent();
  const [isVisible, setIsVisible] = useState(false);
  const [email, setEmail] = useState('');
  const [deliveryChannel, setDeliveryChannel] = useState('email');
  const isEmailChannel = deliveryChannel === 'email';
  const panelRef = useRef(null);
  const closeRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    if (!preferencesAllowed) {
      setIsVisible(false);
      return undefined;
    }
    if (readStoredValue('dajashop_newsletter_seen', 'preferences')) return undefined;
    const timer = window.setTimeout(() => {
      if (readStoredValue('dajashop_newsletter_seen', 'preferences')) return;
      writeStoredValue('dajashop_newsletter_seen', 'true', 'preferences');
      setIsVisible(true);
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [preferencesAllowed]);

  const handleClose = useCallback(() => {
    setIsVisible(false);
  }, []);

  useEffect(() => {
    if (!isVisible) return undefined;
    const previousFocus = document.activeElement;
    const panel = panelRef.current;
    closeRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && panel?.contains(document.activeElement)) {
        event.preventDefault();
        event.stopPropagation();
        handleClose();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      // This is a non-modal corner dialog: Tab may leave it normally.
      // Do not pull focus back if the visitor already moved elsewhere.
      if ((panel?.contains(document.activeElement) || document.activeElement === document.body)
        && previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [isVisible, handleClose]);

  function openSignup(event) {
    event.preventDefault();
    if (isEmailChannel) onSignup(event.currentTarget.elements.newsletterEmail.value);
  }

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          className="newsletter-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
        >
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="false"
            aria-labelledby={titleId}
            className="newsletter-modal"
            initial={{ scale: 0.9, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0, y: 20 }}
            transition={{ type: 'spring', stiffness: 300, damping: 25 }}
          >
            <button
              ref={closeRef}
              type="button"
              className="newsletter-close-btn"
              onClick={handleClose}
              aria-label={translateText("Zatvori")}
            >
              <X size={24} />
            </button>
            <div className="newsletter-content">
              <h2 id={titleId}>{translateText('Budite u toku')}</h2>
              <div className="newsletter-copy">
                <p>{translateText('Prijavite se za ponude, novitete i savete o satovima.')}</p>
                {isEmailChannel && (
                  <p>{translateText('Za dobrodošlicu, ostvarite')} <strong>{translateText('10% popusta')}</strong> {translateText('na prvu kupovinu.')}</p>
                )}
              </div>
              <form className="newsletter-form" onSubmit={openSignup} noValidate>
                <NotificationChannelPicker value={deliveryChannel} onChange={setDeliveryChannel} />
                {isEmailChannel && <>
                  <input
                    type="email"
                    name="newsletterEmail"
                    autoComplete="email"
                    value={email}
                    onChange={event => setEmail(event.target.value)}
                    maxLength={240}
                    aria-label={translateText('Vaša email adresa')}
                    placeholder={translateText('Vaša email adresa')}
                    className="newsletter-input"
                  />
                  <button type="submit" className="newsletter-submit" aria-haspopup="dialog">
                    {translateText('Prijavi me')}
                  </button>
                  <p className="newsletter-consent-notice">{translateText('U sledećem koraku potvrđujete prijavu za DajaShop nalog i email novosti.')} <a href={localizePath('/privacy')}>{translateText('Politika privatnosti')}</a></p>
                </>}
              </form>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
