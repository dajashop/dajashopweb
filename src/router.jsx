import { catalogLandings } from './data/catalogLandings.js';
import React, { lazy, Suspense } from 'react';
import { publicPageFiles, publicPageName } from './routing/publicPages.js';
import ClientOnly from './components/ClientOnly.jsx';
import { AdminDashboardSkeleton } from './components/AdminSkeleton.jsx';
import AccountSkeleton from './components/account/AccountSkeleton.jsx';
import ProductSkeleton from './components/product/ProductSkeleton.jsx';
import { useStorefront } from './localization/StorefrontContext.jsx';

import { CartLoading } from './components/StorefrontLoading.jsx';

function CheckoutLoading() { return <CartLoading checkout />; }

function LoadingMessage() {
  const { t } = useStorefront();
  return <p role="status">{t('Učitavanje…')}</p>;
}

function browserPage(loader, fallback = <LoadingMessage />) {
  const Component = lazy(loader);
  return function BrowserPage(props) {
    return <ClientOnly fallback={fallback}><Component {...props} /></ClientOnly>;
  };
}
import { Routes, Route } from 'react-router-dom';
const Cart = import.meta.env.SSR ? CartLoading : browserPage(() => import('./pages/Cart.jsx'), <CartLoading />);
const Checkout = import.meta.env.SSR ? CheckoutLoading : browserPage(() => import('./pages/Checkout.jsx'), <CheckoutLoading />);
const Account = import.meta.env.SSR ? AccountSkeleton : browserPage(() => import('./pages/Account.jsx'), <AccountSkeleton />);
const Orders = import.meta.env.SSR ? () => null : browserPage(() => import('./pages/Orders.jsx'));
const AdminDashboard = import.meta.env.SSR ? AdminDashboardSkeleton : browserPage(() => import('./pages/Admin/AdminDashboard.jsx'), <AdminDashboardSkeleton />);
const VerifyEmail = import.meta.env.SSR ? () => null : browserPage(() => import('./pages/VerifyEmail.jsx'));
const ResetPassword = import.meta.env.SSR ? () => null : browserPage(() => import('./pages/ResetPassword.jsx'));
const NewsletterConfirm = import.meta.env.SSR ? () => null : browserPage(() => import('./pages/NewsletterConfirm.jsx'));
const Logout = import.meta.env.SSR ? () => null : browserPage(() => import('./pages/Logout.jsx'));
import PageStatus from './pages/PageStatus.jsx';
const OrdersPage = import.meta.env.SSR ? AdminDashboardSkeleton : browserPage(() => import('./pages/Admin/OrdersPage'), <AdminDashboardSkeleton />);
const Unsubscribe = import.meta.env.SSR ? () => null : browserPage(() => import('./pages/Unsubscribe.jsx'));

const publicPageModules = import.meta.glob('./pages/{Home,SearchResults,Catalog,OtherCatalog,Collections,Products,About,FAQ,Contact,Usluge,ServiceDetail,Engraving,LegalDocument}.jsx');
const lazyPublicPages = Object.fromEntries(Object.entries(publicPageFiles).map(([name, file]) => [
  name, lazy(publicPageModules[file]),
]));

export async function preloadPublicPage(pathname) {
  const name = publicPageName(pathname);
  if (!name) return undefined;
  const module = await publicPageModules[publicPageFiles[name]]();
  return { [name]: module.default };
}

export default function AppRoutes({ routePages }) {
  const { Home, SearchResults, Catalog, OtherCatalog, Collections, Product, About, FAQ, Contact, Usluge, ServiceDetail, Engraving, LegalDocument } = { ...lazyPublicPages, ...routePages };
  return (
    <Suspense fallback={<LoadingMessage />}>
    <Routes>
      <Route path="/" element={<Home />} />

      {/* --- RUTE ZA ODELJENJA --- */}
      {/* Glavni katalog (Satovi) */}
      {catalogLandings.map(page => <Route key={page.path} path={page.path} element={<Catalog department="satovi" seo={page} />} />)}
      <Route path="/kolekcije-satova" element={<Collections />} />
      <Route path="/magazin/brendovi/:slug" element={<Collections kind="brand" />} />
      <Route path="/magazin/clanci/:slug" element={<Collections kind="article" />} />
      <Route path="/catalog" element={<Catalog department="satovi" />} />
      <Route path="/ostalo" element={<OtherCatalog />} />
      <Route path="/brend/:brandSlug" element={<Catalog department="satovi" />} />
      <Route path="/search" element={<SearchResults />} />
      <Route path="/muski-satovi" element={<Catalog department="satovi" seo={{ title: 'Muški satovi', description: 'Muški ručni satovi brendova Casio, Orient, Daniel Klein i Q&Q. Pronađite model za svaki stil u DajaShop-u.', keywords: 'muski satovi,rucni satovi za muskarce,Casio,Orient,Daniel Klein', path: '/muski-satovi' }} />} />
      <Route path="/zenski-satovi" element={<Catalog department="satovi" seo={{ title: 'Ženski satovi', description: 'Ženski ručni satovi brendova Casio, Daniel Klein, Orient i Q&Q. Izaberite elegantan sat u DajaShop-u.', keywords: 'zenski satovi,rucni satovi za zene,Casio,Daniel Klein,Orient', path: '/zenski-satovi' }} />} />

      {/* Posebne stranice za ostale proizvode */}
      <Route path="/daljinski" element={<Catalog department="daljinski" />} />
      <Route path="/baterije" element={<Catalog department="baterije" />} />
      <Route path="/naocare" element={<Catalog department="naocare" />} />

      <Route path="/product/:slug" element={<Suspense fallback={<ProductSkeleton />}><Product /></Suspense>} />
      <Route path="/cart" element={<Cart />} />
      <Route path="/checkout" element={<Checkout />} />
      <Route path="/account" element={<Account />} />
      <Route path="/account/:section" element={<Account />} />
      <Route path="/orders" element={<Orders />} />
      <Route path="/about" element={<About />} />
      <Route path="/admin" element={<AdminDashboard />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/newsletter-confirm" element={<NewsletterConfirm />} />
      <Route path="/product-alert-confirm" element={<NewsletterConfirm productAlert />} />
      <Route path="/logout" element={<Logout />} />
      <Route path="/faq" element={<FAQ />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/usluge" element={<Usluge />} />
      <Route path="/usluge/:serviceSlug" element={<ServiceDetail />} />
      <Route path="/graviranje" element={<Engraving />} />
      <Route path="/admin/orders" element={<OrdersPage />} />
      <Route path="/privacy" element={<LegalDocument kind="privacy" />} />
      <Route path="/cookies" element={<LegalDocument kind="cookies" />} />
      <Route path="/terms" element={<LegalDocument kind="terms" />} />
      <Route path="/withdrawal" element={<LegalDocument kind="withdrawal" />} />
      <Route path="/unsubscribe" element={<Unsubscribe />} />
      <Route path="*" element={<PageStatus />} />
    </Routes>
    </Suspense>
  );
}
