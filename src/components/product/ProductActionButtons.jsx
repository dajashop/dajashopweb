import { useStorefront } from '../../localization/StorefrontContext.jsx';
import { Bell, BellRing, Heart } from 'lucide-react';
import { storefrontFeatures } from '../../config/storefrontFeatures.js';
import './ProductActions.css';
import { isProcurementUnavailable } from '../../utils/productAvailability.js';

export default function ProductActionButtons({ product, subscribedTypes = [], onAdd, onWishlist, onRequestAlert, isLiked, disabled }) {
  const { t: translateText } = useStorefront();
  const inStock = product.availability?.inStock ?? product.inStock;
  const procurementUnavailable = isProcurementUnavailable(product);
  const useStockAwareActions = storefrontFeatures.stockAwarePurchaseActions;
  const showPriceAlerts = storefrontFeatures.customerPriceAlerts;
  const outOfStockAlertType = 'back_in_stock';
  const outOfStockSubscribed = subscribedTypes.includes(outOfStockAlertType);

  return (
    <div className="actions-container">
      {procurementUnavailable ? (
        <button type="button" className="cta-button" disabled>{translateText('Nedostupno za poručivanje')}</button>
      ) : useStockAwareActions && !inStock ? (
        <button
          type="button"
          className={`stock-alert-button${outOfStockSubscribed ? ' is-subscribed' : ''}`}
          onClick={() => onRequestAlert?.(outOfStockAlertType)}
        >
          {outOfStockSubscribed ? (
            <BellRing size={19} />
          ) : (
            <Bell size={19} />
          )}
          {translateText(outOfStockSubscribed ? 'Obaveštenje je uključeno' : 'Obavesti me kada bude na stanju')}
        </button>
      ) : (
        <button className="cta-button" disabled={disabled} onClick={onAdd}>{translateText("Dodaj u korpu")}</button>
      )}

      <button
        className="wishlist-button"
        onClick={onWishlist}
        title={translateText(isLiked ? 'Ukloni iz želja' : 'Dodaj u želje')}
      >
        <Heart
          size={24}
          className={isLiked ? 'heart-icon active' : 'heart-icon'}
        />
      </button>
      {showPriceAlerts && !procurementUnavailable && (
      <button
        type="button"
        className={`price-alert-button${subscribedTypes.includes('price_change') ? ' is-subscribed' : ''}`}
        onClick={() => onRequestAlert?.('price_change')}
        title={translateText(subscribedTypes.includes('price_change') ? 'Pratite promenu cene' : 'Obavesti me kada se cena promeni')}
        aria-label={translateText(subscribedTypes.includes('price_change') ? 'Pratite promenu cene' : 'Obavesti me kada se cena promeni')}
      >
        {subscribedTypes.includes('price_change') ? <BellRing size={22} aria-hidden="true" /> : <Bell size={22} aria-hidden="true" />}
      </button>
      )}
    </div>
  );
}
