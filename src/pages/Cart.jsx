import { CartLoading } from '../components/StorefrontLoading.jsx';
import { useStorefront } from '../localization/StorefrontContext.jsx';
import React, { useState, useEffect, useRef } from 'react';
import './Cart.css';
import { Link } from 'react-router-dom';
import useSavedCartItems from '../hooks/useSavedCartItems.js';
import { confirmSavedProduct, confirmedCartItem } from '../services/savedProduct.js';
import { useCartPrices } from '../hooks/useCartPrices.js';
import { useFlash } from '../hooks/useFlash';
import { useCart } from '../hooks/useCart.js';
import CartProductImage from '../components/CartProductImage.jsx';
import CartImagePreview from '../components/CartImagePreview.jsx';
import EngravingSummary from '../components/engraving/EngravingSummary';
import { useUndo } from '../hooks/useUndo.js';
import { usePromo } from '../hooks/usePromo.js';
import { useAuth } from '../hooks/useAuth.js'; // NOVO: Importujemo Auth

// eslint-disable-next-line no-unused-vars
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import ConfirmModal from '../components/modals/ConfirmModal.jsx';
import {
  ShoppingBag,
  ZoomIn,
  Bookmark,
  RotateCcw,
  ShieldCheck,
  Trash2,
  ArrowRight,
  Minus,
  Plus,
  Ticket,
  XCircle,
  Truck,
  X,
} from 'lucide-react';
import SEOHead from '../components/seo/SEOHead.jsx';
import { commerceSeoConfig } from '../config/seo.js';

function QtyInput({ value, id, dispatch }) {
  const { t: translateText } = useStorefront();

  const [localVal, setLocalVal] = useState(value);
  const clampQty = (n) => Math.max(1, Math.min(99, n));

  useEffect(() => setLocalVal(value), [value]);

  const handleBlur = () => {
    let n = parseInt(localVal, 10);
    n = clampQty(isNaN(n) ? 1 : n);
    setLocalVal(n);
    if (n !== value) dispatch({ type: 'SET_QTY', id: id, qty: n });
  };
  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleBlur();
      e.target.blur();
    }
  };

  return (
    <input
      id={`cart-quantity-${encodeURIComponent(id)}`}
      name="quantity"
      className="cart__qty no-spin"
      type="number"
      min="1"
      max="99"
      value={localVal}
      onChange={(e) => setLocalVal(e.target.value)}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      aria-label={translateText("Količina proizvoda")}
      inputMode="numeric"
    />
  );
}

// NOVO: Dodat prop 'loading'
function PromoCodeSection({
  onApply,
  activeCode,
  onRemove,
  error,
  success,
  loading,
}) {
  const { t: translateText } = useStorefront();

  const [code, setCode] = useState('');
  const inputRef = useRef(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    const promotion = await onApply(code);
    if (promotion) setCode('');
  };

  if (activeCode) {
    return (
      <div className="promo-box applied">
        <div className="input-wrapper applied-wrapper">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              overflow: 'hidden',
            }}
          >
            <Ticket size={18} className="icon" style={{ color: '#4ade80' }} />
            <span className="applied-text">{translateText("Kod ")}<strong>{translateText(activeCode)}</strong>{translateText(" aktivan")}</span>
          </div>
          <button type="button" onClick={() => onRemove()} className="btn-remove-code" aria-label={translateText("Ukloni promo kod")}>
            <X size={16} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <details className="cart__promo" onToggle={event => {
      if (event.currentTarget.open) inputRef.current?.focus({ preventScroll: true });
    }}>
      <summary>{translateText("Imaš promo kod?")}</summary>
      <form className="promo-box" onSubmit={handleSubmit}>
        <div className={`input-wrapper ${error ? 'border-red-500' : ''}`}>
          <Ticket size={18} className={`icon ${error ? 'text-red-500' : ''}`} />
          <input
            type="text"
            ref={inputRef}
            id="cart-promo-code"
            name="promoCode"
            aria-label={translateText("Promo kod")}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'cart-promo-error' : undefined}
            placeholder={translateText("Kod")}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            disabled={loading} // Onemogućeno dok se učitava
          />
        </div>
        <button
          type="submit"
          className="btn btn-primary promo-btn"
          disabled={code.length < 3 || loading}
        >
          {translateText(loading ? 'Provera...' : 'Potvrdi')}
        </button>
      </form>
      {error && (
        <p id="cart-promo-error" role="alert"
          style={{
            color: '#ef4444',
            fontSize: '0.8rem',
            marginTop: '8px',
            marginBottom: '10px',
            paddingLeft: '4px',
          }}
        >
          {translateText(error)}
        </p>
      )}
      {success && (
        <p
          style={{
            color: '#4ade80',
            fontSize: '0.8rem',
            marginTop: '8px',
            marginBottom: '10px',
            paddingLeft: '4px',
          }}
        >
          {translateText(success)}
        </p>
      )}
    </details>
  );
}

export default function Cart() {
  const { t: translateText, money } = useStorefront();

  const [previewItem, setPreviewItem] = useState(null);
  const reduceMotion = useReducedMotion();
  const { items, total, dispatch, ready, loadFailed, retry: retryCart } = useCart();
  const unavailableItems = useCartPrices(items, dispatch, ready);
  const { showUndo } = useUndo();
  const { user, authReady } = useAuth();
  const saved = useSavedCartItems(user);
  const { flash } = useFlash();
  const activeItemsRef = useRef(items);
  activeItemsRef.current = items;
  const [restoring, setRestoring] = useState(null);
  const [showClearModal, setShowClearModal] = useState(false);

  // NOVO: Uzimamo i 'loading' status iz hook-a
  const {
    appliedPromo,
    validateAndApply,
    removePromo,
    error,
    successMsg,
    loading,
  } = usePromo({ user, authReady, items, total });

  const FREE_SHIPPING_LIMIT = commerceSeoConfig.freeShippingThreshold;
  const SHIPPING_COST = 380;

  const discountAmount = appliedPromo ? appliedPromo.amount : 0;
  const subtotalAfterDiscount = total - discountAmount;

  const isFreeShipping = appliedPromo?.freeShipping || subtotalAfterDiscount >= FREE_SHIPPING_LIMIT;
  const missingForFree = FREE_SHIPPING_LIMIT - subtotalAfterDiscount;
  const progressPct = isFreeShipping ? 100 : Math.max(0, (subtotalAfterDiscount / FREE_SHIPPING_LIMIT) * 100);

  const finalTotal =
    subtotalAfterDiscount + (isFreeShipping ? 0 : SHIPPING_COST);

  const clampQty = (n) => Math.max(1, Math.min(99, n));

  const handleApplyPromo = (code) => {
    // NOVO: Prosleđujemo 'user' kao četvrti argument za proveru u bazi
    return validateAndApply(code, total, items, user, false);
  };

  const saveForLater = (item) => {
    if (!saved.save(item)) { flash('Čuvanje nije uspelo', 'Proizvod je ostao u korpi. Proverite da li browser dozvoljava lokalno čuvanje.', 'error'); return; }
    const id = item.lineId || item.id;
    dispatch({ type: 'REMOVE', id });
    if (items.length === 1) removePromo({ suppressWelcome: false });
  };

  const restoreSaved = async (item) => {
    const id = item.lineId || item.id;
    setRestoring(id);
    try {
      const product = await confirmSavedProduct(item);
      const currentItems = activeItemsRef.current;
      const active = currentItems.find(entry => (entry.lineId || entry.id) === id);
      const qty = Math.min(item.qty, Math.max(0, 99 - (active?.qty || 0)));
      if (!qty) { flash('Korpa', 'Za ovaj proizvod je već izabrana maksimalna količina.', 'info'); return; }
      const restored = confirmedCartItem(item, product, currentItems, qty);
      if (!saved.take(item, qty)) throw new Error('Sačuvana lista je promenjena ili nije dostupna. Pokušajte ponovo.');
      dispatch({ type: 'ADD', item: restored, qty });
    } catch (error) {
      flash('Proizvod nije vraćen', error.message || 'Pokušajte ponovo.', 'error');
    } finally { setRestoring(null); }
  };

  const performRemove = (item) => {
    dispatch({ type: 'REMOVE', id: item.lineId || item.id });
    showUndo(item, () => {
      dispatch({ type: 'ADD', item: item, qty: item.qty });
    });
  };

  const handleDecrease = (item) => {
    if (item.qty > 1) {
      dispatch({ type: 'SET_QTY', id: item.lineId || item.id, qty: item.qty - 1 });
    } else {
      performRemove(item);
    }
  };

  const performClear = () => {
    const itemsToRestore = [...items];

    dispatch({ type: 'CLEAR' });
    setShowClearModal(false);
    removePromo({ suppressWelcome: false });

    showUndo({ name: 'Sve proizvode' }, () => {
      itemsToRestore.forEach((item) => {
        dispatch({ type: 'ADD', item: item, qty: item.qty });
      });
    });
  };

  if (!ready) return <CartLoading failed={loadFailed} retry={retryCart} />;
  return (
    <div className="cart container">
      <SEOHead title={translateText("Korpa")} noIndex={true} />
      {previewItem && <CartImagePreview key={previewItem.lineId || previewItem.id} item={previewItem} onClose={() => setPreviewItem(null)} />}

      <ConfirmModal
        isOpen={showClearModal}
        onClose={() => setShowClearModal(false)}
        onConfirm={performClear}
        title={translateText("Isprazni korpu?")}
        description={translateText("Da li ste sigurni da želite da uklonite sve proizvode? Sve stavke biće uklonjene iz korpe.")}
        isDanger={true}
      />

      <div className="cart__header">
        <div className="cart__title">
          <ShoppingBag aria-hidden /> <h1>{translateText("Vaša korpa")}</h1>
        </div>
        <div className="header-actions">
          {items.length > 0 && (
            <div className="cart__badge" aria-label={translateText(`${items.length} stavki`)}>
              {translateText(items.length)}
            </div>
          )}
        </div>
      </div>

      {items.length === 0 && (
        <motion.div
          className="empty glass card"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
        >
          <div className="empty__iconWrap">
            <ShoppingBag className="empty__icon" aria-hidden />
          </div>
          <h2>{translateText("Korpa je prazna")}</h2>
          <p className="muted">{translateText("Pogledaj našu kolekciju satova i pronađi onaj pravi.")}</p>
          <Link to="/catalog" className="btn btn-primary">{translateText("U katalog ")}<ArrowRight size={18} aria-hidden />
          </Link>
        </motion.div>
      )}

      {items.length > 0 && (
        <div className="cart-content-grid">
          <motion.div
            className="card glass cart__wrap items-list-panel"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className="cart__rows" role="region" aria-label={translateText("Proizvodi u korpi")}>
              <AnimatePresence initial={false} mode="popLayout">
                {items.map((it) => (
                  <motion.div
                    key={it.lineId || it.id}
                    className="cart__row"
                    layout="position"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: reduceMotion ? 0 : 0.18 }}
                  >
                    <button type="button" className="cart__image-button" onClick={() => setPreviewItem(it)} aria-label={translateText(`Uvećaj slike: ${it.name}`)}>
                      <ShoppingBag className="cart__image-fallback" size={28} aria-hidden="true" />
                      <CartProductImage item={it} className="cart__thumb" />
                      <span className="cart__zoom"><ZoomIn size={16} aria-hidden="true" /></span>
                    </button>

                    <div className="cart__meta">
                      <Link to={`/product/${it.slug}`} className="cart__name">
                        {translateText(it.name)}
                      </Link>
                      <div className="cart__brand">{translateText(it.brand)}</div>
                      {it.engraving && <div className="cart__engraving">
                        <EngravingSummary item={it} editable />
                      </div>}
                      <button type="button" className="cart__save-later" onClick={() => void saveForLater(it)} disabled={!saved.ready || loading || restoring !== null}>
                        <Bookmark size={13} aria-hidden="true" />{translateText(" Sačuvaj za kasnije")}</button>
                    </div>

                    <div className="cart__purchase">
                      <div className="cart__price">{unavailableItems.has(it) ? translateText('Proizvod trenutno nije dostupan.') : money(it.price * it.qty)}</div>
                      <div className="cart__qtyWrap">
                        <button
                          className="qty__btn"
                          type="button"
                          aria-label={translateText(it.qty === 1 ? `Ukloni ${it.name}` : `Smanji količinu: ${it.name}`)}
                          onClick={() => handleDecrease(it)}
                        >
                          <Minus size={14} />
                        </button>

                        <QtyInput value={it.qty} id={it.lineId || it.id} dispatch={dispatch} />

                        <button
                          className="qty__btn"
                          type="button"
                          aria-label={translateText(`Povećaj količinu: ${it.name}`)}
                          disabled={it.qty >= 99}
                          onClick={() =>
                            dispatch({
                              type: 'SET_QTY',
                              id: it.lineId || it.id,
                              qty: clampQty(it.qty + 1),
                            })
                          }
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                    </div>

                    <button
                      className="cart__remove"
                      type="button"
                      aria-label={translateText(`Ukloni iz korpe: ${it.name}`)}
                      onClick={() => performRemove(it)}
                      title={translateText("Ukloni")}
                    >
                      <XCircle size={18} />
                    </button>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            <div className="cart__clear-row">
              <button
                className="btn btn-ghost btn-clear-all"
                onClick={() => setShowClearModal(true)}
              >
                <Trash2 size={16} />{translateText(" Isprazni celu korpu")}</button>
            </div>
          </motion.div>

          <motion.div
            className="card glass cart__summary-panel"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
          >
            <h3 className="summary-title">{translateText("Pregled porudžbine")}</h3>

            {unavailableItems.size > 0 ? (
              <p role="status">{translateText('Uklonite nedostupne proizvode iz korpe da biste nastavili kupovinu.')}</p>
            ) : <>
            <div className="shipping-progress">
              <div className="shipping-progress__label">
                {isFreeShipping ? (
                  <span className="shipping-progress__complete">
                    <Truck size={14} aria-hidden />{translateText(" Imate besplatnu dostavu!")}</span>
                ) : (
                  <span style={{ color: 'var(--color-text)' }}>{translateText("Još")}{translateText(' ')}
                    <strong style={{ color: '#40a840', fontWeight: 700 }}>
                      {money(missingForFree)}
                    </strong>{translateText(' ')}{translateText("do besplatne dostave")}</span>
                )}
                <span style={{ fontSize: '0.75rem', opacity: 0.7 }}>
                  {translateText(progressPct.toFixed(0))}%
                </span>
              </div>

              <div
                style={{
                  height: 6,
                  width: '100%',
                  background: 'rgba(255,255,255,0.2)',
                  borderRadius: 99,
                  overflow: 'hidden',
                }}
              >
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${progressPct}%` }}
                  transition={{ duration: 0.5, ease: 'easeOut' }}
                  style={{
                    height: '100%',
                    background: '#40a840',
                    borderRadius: 99,
                  }}
                />
              </div>
            </div>

            <div className="summary-details">
              <div className="summary-row subtotal">
                <span className="muted">{translateText("Međuzbir:")}</span>
                <span>{money(total)}</span>
              </div>

              {appliedPromo && (
                <div
                  className="summary-row discount"
                  style={{ color: '#ef4444' }}
                >
                  <span className="muted" style={{ color: '#ef4444' }}>{translateText("Popust (")}{translateText(appliedPromo.code)}):
                  </span>
                  <span>-{money(discountAmount)}</span>
                </div>
              )}

              <div className="summary-row shipping">
                <span className="muted">{translateText("Isporuka:")}</span>
                {isFreeShipping ? (
                  <span style={{ color: '#40a840', fontWeight: 700 }}>{translateText("Besplatna")}</span>
                ) : (
                  <span>{money(SHIPPING_COST)}</span>
                )}
              </div>
            </div>

            <div className="cart__total">
              <span>{translateText("Ukupno za plaćanje")}</span>
              <span className="cart__totalPrice">{money(finalTotal)}</span>
            </div>

            <Link to="/checkout" className="btn btn-primary checkout-btn" aria-disabled={loading || restoring !== null} onClick={event => { if (loading || restoring !== null) event.preventDefault(); }}>{translateText("Nastavi na plaćanje ")}<ArrowRight size={18} aria-hidden />
            </Link>

            <PromoCodeSection
              onApply={handleApplyPromo}
              activeCode={appliedPromo?.code}
              onRemove={removePromo}
              error={error}
              success={successMsg}
              loading={loading}
            />
            </>}

            <div className="cart__note">
              <ShieldCheck size={16} aria-hidden />{translateText(" Sigurna kupovina i garancija")}</div>
          </motion.div>
        </div>
      )}
      {saved.items.length > 0 && <section className="cart__saved" aria-labelledby="saved-cart-title">
        <div className="cart__saved-heading"><h2 id="saved-cart-title"><Bookmark size={20} aria-hidden="true" />{translateText(" Sačuvano za kasnije ")}<span>{translateText(saved.items.length)}</span></h2>
          <p>{translateText("Proizvodi sačuvani za kasnije nisu deo trenutne porudžbine. Vratite ih u korpu kada budete želeli da ih kupite.")}</p>
        </div>
        <div className="cart__saved-list" role="region" aria-label={translateText("Proizvodi sačuvani za kasnije")}>
          {saved.items.map(item => <article key={item.lineId || item.id} className="cart__saved-item">
            <button type="button" className="cart__image-button" onClick={() => setPreviewItem(item)} aria-label={translateText(`Uvećaj slike: ${item.name}`)}>
              <ShoppingBag className="cart__image-fallback" size={24} aria-hidden="true" />
              <CartProductImage item={item} className="cart__thumb" />
              <span className="cart__zoom"><ZoomIn size={14} aria-hidden="true" /></span>
            </button>
            <div className="cart__saved-meta"><Link to={`/product/${item.slug}`} className="cart__name">{translateText(item.name)}</Link><div className="cart__brand">{translateText(item.brand)}</div>
              <p>{money(item.price)}{item.qty > 1 && <span> · {translateText(item.qty)}{translateText(" kom.")}</span>}</p>
              {item.engraving && <span className="cart__saved-engraving">{translateText("Sa sačuvanom gravurom")}</span>}
            </div>
            <div className="cart__saved-actions"><button type="button" className="cart__restore" disabled={restoring !== null || loading || !saved.ready} onClick={() => void restoreSaved(item)}><RotateCcw size={15} aria-hidden="true" />{translateText(restoring === (item.lineId || item.id) ? 'Vraćanje…' : 'Vrati u korpu')}</button>
              <button type="button" className="cart__saved-remove" disabled={restoring !== null} onClick={() => saved.remove(item)} aria-label={translateText(`Ukloni sačuvani proizvod: ${item.name}`)}>{translateText("Ukloni")}</button>
            </div>
          </article>)}
        </div>
      </section>}
    </div>
  );
}
