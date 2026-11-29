import { useStorefront } from '../../localization/StorefrontContext.jsx';
import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../hooks/useAuth.js';
import { motion } from 'framer-motion';
import { Package } from 'lucide-react';
import './OrdersSection.css';
import { ordersApi } from '../../services/dajaPlatform';

// Uvozimo novu komponentu za prikaz pojedinačne porudžbine
import OrderCard from './OrderCard';
import { AccountSectionSkeleton } from './AccountSkeleton.jsx';

function OrdersSection() {
  const { t: translateText } = useStorefront();

  const { user } = useAuth();
  const customerId = user?.id || user?.uid;
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [nextCursor, setNextCursor] = useState(null);
  const [error, setError] = useState(false);
  const request = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    setOrders([]);
    setNextCursor(null);
    setError(false);
    if (!customerId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    ordersApi
      .minePage({}, AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]))
      .then((page) => {
        if (controller.signal.aborted) return;
        setOrders(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });

    return () => controller.abort();
  }, [customerId]);

  async function loadOlder() {
    const controller = request.current;
    if (!controller || loading || !customerId) return;
    setError(false);
    setLoading(true);
    try {
      const page = await ordersApi.minePage({ cursor: nextCursor },
        AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]));
      if (controller.signal.aborted) return;
      setOrders(current => [...new Map([...current, ...page.items].map(order => [order.docId, order])).values()]);
      setNextCursor(page.nextCursor);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  if (loading && !orders.length) return <AccountSectionSkeleton section="orders" />;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="section-content"
    >
           {translateText(' ')}
      <div className="section-header-row mb-6">
               {translateText(' ')}
        <h3 className="text-2xl font-bold text-[var(--color-text)]">{translateText("          Moje porudžbine        ")}{translateText(' ')}
        </h3>
             {translateText(' ')}
      </div>
           {translateText(' ')}
      {error ? <p role="alert">{translateText('Porudžbine nisu učitane.')}{' '}
        <button type="button" onClick={loadOlder}>{translateText('Pokušaj ponovo')}</button>
      </p> : null}
      {orders.length === 0 && !error ? (
        <div className="empty-state flex flex-col items-center justify-center py-12 text-center border border-dashed border-[var(--color-border)] rounded-2xl bg-[var(--color-surface)]">
                   {translateText(' ')}
          <Package
            size={48}
            className="text-[var(--color-muted)] opacity-30 mb-4"
          />
                   {translateText(' ')}
          <p className="text-[var(--color-text)] font-medium">{translateText("            Još uvek nemate porudžbina.          ")}{translateText(' ')}
          </p>
                   {translateText(' ')}
          <p className="text-sm text-[var(--color-muted)] mt-2">{translateText("            Istražite našu ponudu i pronađite savršen sat za sebe.          ")}{translateText(' ')}
          </p>
                 {translateText(' ')}
        </div>
      ) : orders.length > 0 ? (
        <div className="orders-list space-y-4">
                   {translateText(' ')}
          {orders.map((order) => (
            <OrderCard key={order.id} order={order} />
          ))}
                 {translateText(' ')}
        </div>
      ) : null}
      {nextCursor && !error && <button type="button" disabled={loading} onClick={loadOlder}
        className="mt-4 rounded-lg border border-[var(--color-border)] px-4 py-2">
        {translateText('Učitaj starije')}
      </button>}
         {translateText(' ')}
    </motion.div>
  );
}

export default OrdersSection;
