import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { useStorefront } from '../localization/StorefrontContext.jsx';
import { brandUrl, brandChoiceUrl, urlSlug, isBrandPath } from '../utils/catalogUrls.js';
import './Navbar.css';

const groups = [
  {
    label: 'SVI MODELI',
    path: '/catalog',
    children: [
      { label: 'MUŠKI', path: '/muski-satovi' },
      { label: 'ŽENSKI', path: '/zenski-satovi' },
    ],
  },
  ...[
    ['DANIEL KLEIN', ['MUŠKI', 'ŽENSKI']],
    ['CASIO', ['G-SHOCK', 'BABY-G', 'EDIFICE', 'RETRO']],
    ['ORIENT', ['200m DIVERS', 'ŽENSKI']],
    ['ORIENT STAR', ['MUŠKI', 'ŽENSKI']],
    ['Q&Q', ['MUŠKI', 'ŽENSKI']],
  ].map(([label, choices]) => ({
    label,
    brand: true,
    path: brandUrl(label),
    children: choices.map(choice => ({ label: choice, path: brandChoiceUrl(label, choice) })),
  })),
];

export default function NavBar() {
  const { t } = useStorefront();
  const location = useLocation();
  const panelId = useId();
  const navRef = useRef(null);
  const [isMobile, setIsMobile] = useState(false);
  const [submenu, setSubmenu] = useState({ group: null, open: false });
  const [dismissedGroups, setDismissedGroups] = useState(() => new Set());

  const closeSubmenu = useCallback(() => {
    setSubmenu(current => current.open ? { ...current, open: false } : current);
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 1023px)');
    const sync = () => setIsMobile(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    closeSubmenu();
  }, [isMobile, location.pathname, closeSubmenu]);

  useEffect(() => {
    if (!isMobile || !submenu.open) return;

    function onOutsideClick(event) {
      if (!navRef.current?.contains(event.target)) closeSubmenu();
    }

    function onKeyDown(event) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      navRef.current?.querySelector('button[aria-expanded="true"]')?.focus({ preventScroll: true });
      closeSubmenu();
    }

    // Close on an outside tap, not when a vertical scroll starts with a touch.
    document.addEventListener('click', onOutsideClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onOutsideClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isMobile, submenu.open, closeSubmenu]);

  function desktopDropdownProps(label) {
    if (isMobile) return {};
    const reopen = () => setDismissedGroups(previous => {
      if (!previous.has(label)) return previous;
      const next = new Set(previous);
      next.delete(label);
      return next;
    });
    return {
      'data-dismissed': dismissedGroups.has(label) || undefined,
      onPointerEnter: reopen,
      onFocusCapture: event => {
        if (!event.currentTarget.contains(event.relatedTarget)) reopen();
      },
      onClickCapture: event => {
        if (event.target.closest('a')) setDismissedGroups(previous => new Set(previous).add(label));
      },
    };
  }

  const activeBrand = new URLSearchParams(location.search).get('brand')?.trim()
    || (isBrandPath(location.pathname) ? decodeURIComponent(location.pathname.split('/')[2]) : '');
  const isBrandListing = location.pathname === '/catalog' || isBrandPath(location.pathname);
  const overviewLabel = group => group.brand ? t('Svi ') + t(group.label) : t('Svi modeli');

  return (
    <nav ref={navRef} className="navbar" aria-label={t('Glavna navigacija')}>
      <div className="container navbar__wrap">
        <div className="navbar__row">
          {groups.map(group => {
            const active = group.brand
              ? isBrandListing && activeBrand && urlSlug(activeBrand) === urlSlug(group.label)
              : location.pathname === group.path && !activeBrand;
            const className = `navbar__label${active ? ' active' : ''}`;
            return (
              <div key={group.label} className="navbar__group" {...desktopDropdownProps(group.label)}>
                {isMobile ? (
                  <button
                    type="button"
                    className={className}
                    aria-expanded={submenu.open && submenu.group === group}
                    aria-controls={panelId}
                    onClick={() => setSubmenu(current => ({ group, open: !current.open || current.group !== group }))}
                  >
                    {t(group.label)}
                    <ChevronDown className="navbar__chevron" size={14} aria-hidden="true" />
                  </button>
                ) : (
                  <>
                    <Link to={group.path} className={className}>{t(group.label)}</Link>
                    <div className="navbar__dropdown card">
                      <Link to={group.path} className="navbar__overview">{overviewLabel(group)}</Link>
                      {group.children.map(choice => <Link key={choice.path} to={choice.path}>{t(choice.label)}</Link>)}
                    </div>
                  </>
                )}
              </div>
            );
          })}

          <div className="navbar__group" {...desktopDropdownProps('other')}>
            <Link to="/ostalo" className="navbar__label" onClick={closeSubmenu}>{t('Ostalo')}</Link>
            {!isMobile && (
              <div className="navbar__dropdown card">
                <Link to="/naocare">{t('Naočare za sunce')}</Link>
                <Link to="/daljinski">{t('Daljinski')}</Link>
                <Link to="/baterije">{t('Baterije')}</Link>
              </div>
            )}
          </div>
        </div>

        {isMobile && (
          <div id={panelId} className="navbar__sub" data-open={submenu.open} inert={!submenu.open}>
            {submenu.group && (
              <div className="navbar__subrow" key={submenu.group.label}>
                <Link className="navbar__pill navbar__overview" to={submenu.group.path} onClick={closeSubmenu}>
                  {overviewLabel(submenu.group)}
                </Link>
                {submenu.group.children.map(choice => (
                  <Link key={choice.path} className="navbar__pill" to={choice.path} onClick={closeSubmenu}>
                    {t(choice.label)}
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </nav>
  );
}
