import { useStorefront } from '../localization/StorefrontContext.jsx';
// src/pages/Account.jsx

import React, { useEffect } from 'react'; // Dodat useEffect
import { useAuth } from '../hooks/useAuth.js';
import { motion, AnimatePresence } from 'framer-motion';
import { User } from 'lucide-react';
import './Account.css';
import { useNavigate, useParams } from 'react-router-dom'; // <--- NOVO: Import

// Uvezene izdvojene komponente
import AccountNav from '../components/account/AccountNav.jsx';
import AccountSkeleton from '../components/account/AccountSkeleton.jsx';
import ProfileSection from '../components/account/ProfileSection.jsx';
import AddressSection from '../components/account/AddressSection.jsx';
import WishlistSection from '../components/account/WishlistSection.jsx';
import OrdersSection from '../components/account/OrdersSection.jsx';
import SecuritySection from '../components/account/SecuritySection.jsx';
import PrivacySection from '../components/account/PrivacySection.jsx';
import SEOHead from '../components/seo/SEOHead.jsx';

const allowedTabs = ['profile', 'orders', 'security', 'addresses', 'wishlist', 'privacy'];
const defaultTab = 'profile';

export default function Account() {
  const { t: translateText } = useStorefront();

  const { user, authReady, logout, showAuth } = useAuth();
  const navigate = useNavigate();
  const { section } = useParams();

  const activeTab = allowedTabs.includes(section) ? section : defaultTab;

  useEffect(() => {
    if (!section || !allowedTabs.includes(section)) {
      navigate(`/account/${defaultTab}`, { replace: true });
    }
  }, [section, allowedTabs, navigate]);

  if (!authReady) return <AccountSkeleton section={activeTab} />;

  if (!user && activeTab === 'wishlist') return <div className="container account-page">
    <SEOHead title={translateText('Lista želja')} noIndex />
    <p>{translateText('Sačuvano u ovom pregledaču')}</p>
    <WishlistSection guest />
    <button type="button" className="btn-link-primary" onClick={() => showAuth('login')}>{translateText('Prijavi se')}</button>
  </div>;

  if (!user) {
    return (
      <div className="container account-page centered">
        <SEOHead title={translateText("Moj nalog")} noIndex={true} />
        <motion.div
          className="glass account-empty-card"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 200, damping: 20 }}
        >
          <div className="empty-icon-wrap large">
            <User size={64} />
          </div>

          <h1>{translateText("Dobrodošli u Daja Shop Nalog")}</h1>
          <p className="lead">{translateText("Prijavom dobijate pristup praćenju statusa porudžbina, čuvanju adresa i kreiranju liste želja.")}</p>

          <div className="auth-actions">
            <button
              className="btn-primary large"
              onClick={() => showAuth('login')}
            >{translateText("Prijavi se odmah")}</button>
            <button
              className="btn-link-primary"
              onClick={() => showAuth('register')}
            >{translateText("Novi korisnik? Registruj se")}</button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="container account-dashboard">
      <SEOHead title={translateText("Moj nalog")} noIndex={true} />
      <AccountNav
        activeTab={activeTab}
        logout={logout}
      />
      <main className="account-main">
        <AnimatePresence mode="wait">
          {activeTab === 'profile' && <ProfileSection key="prof" user={user} />}
          {activeTab === 'orders' && <OrdersSection key="ord" user={user} />}
          {activeTab === 'security' && (
            <SecuritySection key="sec" user={user} />
          )}
          {activeTab === 'addresses' && (
            <AddressSection key="addr" user={user} />
          )}
          {activeTab === 'wishlist' && <WishlistSection key="wish" />}
          {activeTab === 'privacy' && <PrivacySection key="privacy" user={user} />}
        </AnimatePresence>
      </main>
    </div>
  );
}
