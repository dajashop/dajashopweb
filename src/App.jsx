import CheckoutFooter from './components/checkout/CheckoutFooter.jsx';
import PageScrollbar from './components/ui/PageScrollbar.jsx';
import { catalogLanding } from './data/catalogLandings.js';
import AppRoutes from './router.jsx';
import EngravingSync from './components/engraving/EngravingSync';
import Header, { StorefrontNotice } from './components/Header.jsx';
import Footer from './components/Footer.jsx';
import NewsletterModal from './components/modals/NewsletterModal.jsx';
import WelcomeAccountModal from './components/modals/WelcomeAccountModal.jsx';
import { writeStoredValue } from './services/consentStorage.js';
import AuthModal from './components/AuthModal.jsx';
import { useLocation, useNavigationType } from 'react-router-dom';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useAuth } from './hooks/useAuth.js';
import OrganizationJsonLd from './components/seo/OrganizationJsonLd.jsx';
import WebSiteJsonLd from './components/seo/WebSiteJsonLd.jsx';
import PageStatus from './pages/PageStatus.jsx';
import { usePageData } from './ssr/PageData.jsx';
const BackgroundImageStatus = lazy(() => import('./pages/Admin/components/BackgroundImageStatus.jsx'));

export default function App({ routePages }) {
  const { user, staffReady } = useAuth();
  const { pathname, state } = useLocation();
  const [welcomeEmail, setWelcomeEmail] = useState(null);
  const showNewsletter = !['/checkout', '/product-alert-confirm', '/newsletter-confirm', '/verify-email', '/reset-password', '/unsubscribe', '/logout'].includes(pathname);
  function openWelcomeAccount(email) {
    writeStoredValue('dajashop_newsletter_seen', 'true', 'preferences');
    setWelcomeEmail(email.trim());
  }
  const previousPath = useRef(pathname);
  const navType = useNavigationType();
  const pageData = usePageData()?.data;
  const pageStatus = pageData?.errorPath === pathname ? pageData.errorStatus : null;

  const isWidePage =
    Boolean(catalogLanding(pathname)) ||
    pathname === '/kolekcije-satova' || pathname.startsWith('/magazin/') ||
    pathname.startsWith('/catalog') ||
    pathname.startsWith('/brend/') ||
    pathname === '/search' ||
    pathname === '/muski-satovi' ||
    pathname === '/zenski-satovi' ||
    pathname === '/daljinski' ||
    pathname === '/baterije' ||
    pathname === '/naocare' ||
    pathname === '/usluge' || pathname.startsWith('/usluge/') ||
    pathname === '/logout' ||
    pathname === '/verify-email' ||
    pathname === '/newsletter-confirm' || pathname === '/product-alert-confirm' ||
    pathname === '/reset-password' || Boolean(pageStatus);
  const isFullBleedPage =
    pathname === '/logout' || pathname === '/verify-email' || pathname === '/reset-password' || pathname === '/newsletter-confirm' || pathname === '/product-alert-confirm' || Boolean(pageStatus);

  // Resetovanje skrola na vrh pri promeni stranice (samo za PUSH/REPLACE)
  useEffect(() => {
    const from = previousPath.current;
    previousPath.current = pathname;
    if (state?.variantTransition && from.startsWith('/product/') && pathname.startsWith('/product/')) return;
    if (navType === 'POP') return; // Back/Forward zadrži native scroll restore
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname, navType, state]);

  return (
    <div
      className={
        pathname === '/checkout' ? 'app-root app-checkout' : isFullBleedPage ? 'app-root app-root--seamless-footer' : 'app-root'
      }
    >
      <OrganizationJsonLd />
      <WebSiteJsonLd />
      <StorefrontNotice />
      <Header />
      <EngravingSync />
      {user && staffReady && <Suspense fallback={null}><BackgroundImageStatus /></Suspense>}
      <main
        className={isWidePage ? 'w-full' : 'container'}
        style={isFullBleedPage ? undefined : { padding: '20px 0 48px' }}
      >
        <AuthModal />
        {pageStatus ? <PageStatus status={pageStatus} /> : <AppRoutes routePages={routePages} />}
      </main>
      {pathname === '/checkout' ? <CheckoutFooter /> : <Footer accountEmail={user?.email} onSignup={openWelcomeAccount} />}
      {showNewsletter && welcomeEmail === null && <NewsletterModal onSignup={openWelcomeAccount} />}
      {welcomeEmail !== null && <WelcomeAccountModal user={user} initialEmail={welcomeEmail} onClose={() => setWelcomeEmail(null)} />}
      <PageScrollbar />
    </div>
  );
}
