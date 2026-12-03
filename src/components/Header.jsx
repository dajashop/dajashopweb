import LanguageOffer from '../localization/LanguageOffer.jsx';
import { useStorefront } from '../localization/StorefrontContext.jsx';
import React, { useEffect, useState, useRef } from 'react';
import './Header.css';
import { Link, useLocation } from 'react-router-dom';
import NavBar from './NavBar.jsx';
import SearchBar from './SearchBar.jsx';
import { useCart } from '../hooks/useCart.js';
import HeaderLoginButton from './HeaderLoginButton.jsx';
import { useAuth } from '../hooks/useAuth.js';
import useMobileHeaderSearch from '../hooks/useMobileHeaderSearch.js';
// [NOVO] Dodat import za ShoppingBag
import { Heart, ShoppingBag, X } from 'lucide-react';
import { useWishlist } from '../context/WishlistProvider.jsx';
import { useConsent } from '../context/ConsentContext.jsx';

import HamburgerMenu from './HamburgerMenu.jsx';
import StorefrontPreferences from '../localization/StorefrontPreferences.jsx';
import brandLogo from '../assets/dajashop-logo.svg';

const NOTICE_DISMISSED_KEY = 'daja:prelaunch-notice-dismissed';

export function StorefrontNotice() {
  const { t } = useStorefront();
  const { authReady, staffReady } = useAuth();
  const { hasDecision, loading } = useConsent();
  const { pathname } = useLocation();
  const [dismissed, setDismissed] = useState(null);

  useEffect(() => {
    try {
      setDismissed(window.sessionStorage.getItem(NOTICE_DISMISSED_KEY) === '1');
    } catch {
      setDismissed(false);
    }
  }, []);

  const pending = dismissed === null || loading || (hasDecision && !authReady);
  if (dismissed || staffReady || (pending && pathname !== '/checkout')) return null;

  function dismiss() {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(NOTICE_DISMISSED_KEY, '1');
    } catch {
      // The notice can still be dismissed when storage is unavailable.
    }
  }

  return (
    <div className="storefront-notice" data-pending={pending || undefined} inert={pending}>
      <p>
        {t('Sajt je u pripremi i još nije zvanično pušten u rad. Za porudžbine i pitanja pozovite')}{' '}
        <a href="tel:+381641262425">064 126 24 25</a>.
      </p>
      <button type="button" onClick={dismiss} aria-label={t('Zatvori obaveštenje')}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

export default function Header() {
  const { t: translateText } = useStorefront();

  const { count, cart, ready } = useCart();
  const { count: wishlistCount } = useWishlist();
  const { user, staffReady } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [unreadOrders, setUnreadOrders] = useState(0);
  const { pathname } = useLocation();
  const mobileSearchEnabled = pathname !== '/checkout';

  const anchorRef = useRef(null);
  const startRef = useRef(null);
  const stickyRef = useRef(null);
  const gridRef = useRef(null);
  const slotRef = useRef(null);
  useMobileHeaderSearch({ enabled: mobileSearchEnabled, startRef, stickyRef, gridRef, slotRef });

  return (
    <>
      <div ref={startRef} className="header-scroll-start" aria-hidden="true" hidden={!mobileSearchEnabled} />
      <div ref={stickyRef} className="header-sticky" data-mobile-search={mobileSearchEnabled ? '' : undefined}>
        <header className="header card shadow" data-site-header>
          <div ref={gridRef} className="container header__grid">
            <Link to="/" className="header__brand">
              <span className="header__brand-sizing" aria-hidden="true">{translateText("DajaShop")}</span>
              <img className="header__brand-logo" src={brandLogo} alt="DajaShop" />
            </Link>

            <div className="header__search" role="search" aria-label={translateText('Pretraga')}>
              <SearchBar />
            </div>
            <span ref={slotRef} className="header__search-slot" aria-hidden="true" />

            <div className="header__actions">
              <Link className="header__cart" to="/cart" aria-label={ready ? `${translateText('Korpa')} (${count})` : translateText('Korpa')}>
                <ShoppingBag size={22} />
                <span className="badge" style={{ visibility: ready ? undefined : 'hidden' }} aria-hidden="true">{count > 99 ? '99+' : count}</span>
              </Link>

              <Link
                className="header__wishlist"
                to="/account/wishlist"
                title={translateText("Lista želja")}
              >
                <Heart size={22} />
                {ready && wishlistCount > 0 && (
                  <span className="badge">{wishlistCount > 99 ? '99+' : wishlistCount}</span>
                )}
              </Link>

              <StorefrontPreferences />
              <HeaderLoginButton />

              <button
                ref={anchorRef}
                className="hamburger"
                aria-label={translateText(menuOpen ? 'Zatvori meni' : 'Otvori meni')}
                aria-expanded={menuOpen}
                aria-controls="hm-panel"
                onClick={() => setMenuOpen((v) => !v)}
              >
                <span className="hamburger__line"></span>
                <span className="hamburger__line"></span>
                <span className="hamburger__line"></span>
                {unreadOrders > 0 && (
                  <span className="hamburger__notification" aria-label={translateText(`${unreadOrders} novih porudžbina`)}>
                    {translateText(unreadOrders > 99 ? '99+' : unreadOrders)}
                  </span>
                )}
              </button>
              {!menuOpen && <LanguageOffer mobile anchorRef={anchorRef} />}
            </div>
          </div>

          <NavBar />

          <HamburgerMenu
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            count={count}
            cart={cart}
            user={user}
            staffReady={staffReady}
            anchorEl={anchorRef}
            onUnreadOrdersChange={setUnreadOrders}
          />
        </header>
      </div>
    </>
  );
}
