import { useEffect, useRef, useState } from 'react';
import { customerApi } from '../services/dajaPlatform.js';
import { useFlash } from './useFlash.js';
import { useStorefront } from '../localization/StorefrontContext.jsx';

const priceKey = item => `${item.productId || item.id}/${item.variantId || ''}`;

export function useCartPrices(items, dispatch, ready, step) {
  const { flash } = useFlash();
  const { t } = useStorefront();
  const [unavailableKeys, setUnavailableKeys] = useState(() => new Set());
  const lines = JSON.stringify(items.map(item => ({ productId: item.productId || item.id, variantId: item.variantId || undefined })));
  const latest = useRef(null);
  latest.current = { items, lines, dispatch, t, flash };
  useEffect(() => {
    if (!ready || lines === '[]') return;
    let controller;
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      controller?.abort();
      const check = new AbortController();
      controller = check;
      try {
        const { prices } = await customerApi.cartPrices(JSON.parse(lines), check.signal);
        const current = latest.current;
        if (check.signal.aborted || current.lines !== lines || !Array.isArray(prices) ||
            prices.length !== current.items.length || !prices.every(p => p === null || (Number.isFinite(p) && p >= 0))) return;
        setUnavailableKeys(new Set(current.items.filter((_, i) => prices[i] === null).map(priceKey)));
        if (!prices.some((p, i) => p !== null && p !== current.items[i].price)) return;
        const updatedPrices = prices.map((p, i) => p ?? current.items[i].price);
        current.dispatch({ type: 'REPRICE', prices: updatedPrices, items: current.items });
        current.flash(current.t('Cena u korpi je promenjena'), current.t('Pogledajte ažurirane cene pre potvrde porudžbine.'), 'info');
      } catch { /* Checkout independently confirms every unit price before creating an order. */ }
    };
    void refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      controller?.abort();
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [ready, lines, step]);
  return new Set(items.filter(item => unavailableKeys.has(priceKey(item))));
}
