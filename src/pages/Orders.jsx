import { useStorefront } from '../localization/StorefrontContext.jsx';
import React from 'react';
import { Link } from 'react-router-dom';
import SEOHead from '../components/seo/SEOHead.jsx';
import OrdersSection from '../components/account/OrdersSection.jsx';
import { useAuth } from '../hooks/useAuth.js';

export default function Orders() {
  const { t: translateText } = useStorefront();
  const { authReady, user } = useAuth();

  return (
    <div>
      <SEOHead title={translateText("Moje porudžbine")} noIndex={true} />
      {authReady && (user ? <OrdersSection /> : <Link to="/account">{translateText('Prijavite se da biste videli porudžbine.')}</Link>)}
    </div>
  );
}
