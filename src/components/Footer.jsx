import { useStorefront } from '../localization/StorefrontContext.jsx';
import { Link } from 'react-router-dom';
import { seoConfig } from '../config/seo.js';
import brandLogo from '../assets/dajashop-logo.svg';
import {
  MapPin,
  Phone,
  Mail,
  FileText,
  ArrowRight,
} from 'lucide-react';
import './Footer.css';
import SocialLinks from './SocialLinks.jsx';
import { useConsent } from '../context/ConsentContext.jsx';

export default function Footer({ accountEmail = '', onSignup }) {
  const { t: translateText } = useStorefront();

  const year = new Date().getFullYear();
  const { openSettings } = useConsent();
  function openSignup(event) {
    event.preventDefault();
    onSignup(event.currentTarget.elements.newsletterEmail.value);
  }

  return (
    <footer className="footer">
      {/* Traka za prijavu na novosti. */}
      <div className="footer-newsletter-strip" id="novosti">
        <div className="container footer-newsletter-content">
          <div className="footer-newsletter-text">
            <h3>{translateText('Budite u toku')}</h3>
            <p>{translateText('Prijavite se za ekskluzivne ponude, novitete i savete o satovima.')}</p>
            <p className="footer-newsletter-offer"><strong>{translateText('10% na prvu porudžbinu')}</strong> {translateText('uz DajaShop nalog i potvrđen email.')}</p>
          </div>

          <div className="footer-newsletter-form">
            <form onSubmit={openSignup} noValidate>
              <div className="footer-input-wrapper">
                <Mail className="footer-input-icon" size={18} aria-hidden="true" />
                <input
                  type="email"
                  name="newsletterEmail"
                  autoComplete="email"
                  placeholder={translateText('Vaša email adresa...')}
                  aria-label={translateText('Email adresa')}
                  aria-describedby="footer-newsletter-consent"
                  defaultValue={accountEmail}
                  onFocus={event => event.currentTarget.select()}
                  maxLength={240}
                />
                <button type="submit" className="footer-submit-btn" aria-haspopup="dialog">
                  <ArrowRight size={18} aria-hidden="true" />
                  <span className="btn-text">{translateText('Prijavi me')}</span>
                </button>
              </div>
              <p id="footer-newsletter-consent" className="footer-newsletter-consent-notice">
                {translateText('U sledećem koraku potvrđujete prijavu za DajaShop nalog i email novosti.')} <Link to="/privacy">{translateText('Politika privatnosti')}</Link>
              </p>
            </form>
          </div>
        </div>
      </div>

      {/* === GLAVNI FUTER === */}
      <div className="footer__glass">
        <div className="container footer__content">
          <div className="footer__col brand-col">
            <Link to="/" className="footer__brand">
              <img className="footer__brand-logo" src={brandLogo} alt="DajaShop" width="181" height="105" />
            </Link>
            <p className="footer__desc">{translateText("Vaša pouzdana destinacija za originalne satove od 2007. Kvalitet, tradicija i stil na jednom mestu.")}</p>
            <SocialLinks className="footer__socials" />
          </div>

          <div className="footer__col footer__explore">
            <h3 className="footer__title">{translateText("Istraži")}</h3>
            <nav className="footer__nav">
              <Link to="/muski-satovi">{translateText("Muški satovi")}</Link>
              <Link to="/zenski-satovi">{translateText("Ženski satovi")}</Link>
              <Link to="/kolekcije-satova">{translateText("Brendovi i kolekcije")}</Link>
              <Link to="/about">{translateText("O nama")}</Link>
              <Link to="/usluge">{translateText("Usluge")}</Link>
            </nav>
          </div>

          <div className="footer__col footer__contact-col">
            <h3 className="footer__title">{translateText("Kontakt")}</h3>
            <ul className="footer__contact">
              <li>
                <Link
                  to="/contact"
                  className="footer__contact-row"
                  aria-label={translateText("Adresa")}
                >
                  <MapPin size={18} />
                  <span>{translateText("Obrenovićeva bb, Podzemni prolaz, lokal C31, 18105 Niš")}</span>
                </Link>
              </li>
              <li>
                <a
                  href="tel:+381641262425"
                  className="footer__contact-row"
                  aria-label={translateText("Telefonski broj")}
                >
                  <Phone size={18} />
                  <span>064/126-2425</span>
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${seoConfig.business.email}`}
                  className="footer__contact-row"
                  aria-label={translateText("Email adresa")}
                >
                  <Mail size={18} />
                  <span>{seoConfig.business.email}</span>
                </a>
              </li>
              <li className="footer__contact-row">
                <FileText size={18} aria-hidden="true" />
                <span>{translateText("PIB")}: 104852069</span>
              </li>
            </ul>
          </div>

          <div className="footer__col footer__hours-col">
            <h3 className="footer__title">{translateText("Radno vreme")}</h3>
            <ul className="footer__hours">
              <li>
                <span>{translateText("Pon – Pet:")}</span> <span className="footer__hours-value">10:00 – 20:00</span>
              </li>
              <li>
                <span>{translateText("Subota:")}</span> <span className="footer__hours-value">10:00 – 15:00</span>
              </li>
              <li>
                <span>{translateText("Nedelja:")}</span><span className="footer__hours-value">{translateText(" Zatvoreno")}</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer__bottom">
          <div className="container footer__bottomWrap">
            <p>&copy; {translateText(year)}{translateText(" Daja Shop. Sva prava zadržana.")}</p>
            <div className="footer__links">
              <Link to="/terms">{translateText("Uslovi kupovine i korišćenja")}</Link>
              <Link to="/withdrawal">{translateText("Obrazac za odustanak")}</Link>
              <Link to="/privacy">{translateText("Politika privatnosti")}</Link>
              <Link to="/cookies">{translateText("Kolačići")}</Link>
              <button type="button" className="footer__privacy-button" onClick={openSettings}>{translateText("Podešavanja privatnosti")}</button>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
