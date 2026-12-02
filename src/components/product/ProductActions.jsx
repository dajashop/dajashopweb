import ProductActionButtons from './ProductActionButtons.jsx';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../../hooks/useAuth.js';
import { useFlash } from '../../hooks/useFlash.js';
import { productAlertSubscriptions } from '../../services/dajaPlatform.js';
import ProductAlertModal from '../modals/ProductAlertModal.jsx';
import { useWatchAlertStatus } from '../../services/watchAlertStatus.js';

export default function ProductActions({ product, onAdd, onWishlist, isLiked, disabled = false }) {
  const { user } = useAuth();
  const { flash } = useFlash();
  const [guestAlertType, setGuestAlertType] = useState(null);
  const alerts = useWatchAlertStatus(product.id, product.variantId);
  const subscribedTypes = [...alerts.email, ...alerts.whatsapp];

  useEffect(() => setGuestAlertType(null), [product.id, product.variantId]);

  const handleGuestSubscription = ({ type, deliveryChannel, newsletterWarning, contact, requiresConfirmation }) => {
    if (requiresConfirmation) {
      setGuestAlertType(null);
      flash('Potvrdite email adresu', 'Proverite email i potvrdite prijavu preko dugmeta u poruci. Obaveštenje će se tada uključiti.', 'info');
      return;
    }
    if (!user?.email && !user?.phoneNumber) {
      productAlertSubscriptions.markSubscribed(
        product.id,
        product.variantId,
        type,
        contact,
      );
    }
    window.dispatchEvent(new Event('daja:product-alerts-changed'));
    setGuestAlertType(null);
    flash(
      'Obaveštenje je uključeno',
      newsletterWarning
        ? 'Obaveštenje je sačuvano, ali prijava na novosti nije uspela.'
        : deliveryChannel === 'sms'
          ? 'Javićemo vam SMS-om čim se promeni stanje ili cena artikla.'
          : 'Javićemo vam emailom čim se promeni stanje ili cena artikla.',
      newsletterWarning ? 'info' : 'success',
    );
  };

  return (
    <div className="product-actions">
      <ProductActionButtons product={product} subscribedTypes={subscribedTypes} onRequestAlert={setGuestAlertType}
        onAdd={onAdd} onWishlist={onWishlist} isLiked={isLiked} disabled={disabled} />

      <ProductAlertModal
        isOpen={Boolean(guestAlertType)}
        onClose={() => setGuestAlertType(null)}
        product={product}
        type={guestAlertType}
        initialEmail={user?.email ?? ''}
        initialPhone={user?.phoneNumber ?? ''}
        authenticated={Boolean(user?.email || user?.phoneNumber)}
        onSubscribed={handleGuestSubscription}
      />
    </div>
  );
}
