import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { CartCtx } from './CartContext.jsx';
import { useAuth } from '../hooks/useAuth';
import { customerApi, subscribePublicCatalogRealtime } from '../services/dajaPlatform';
import { applyPublicProductRealtimeEvent } from '../services/products';
import { useConsent } from './ConsentContext.jsx';
import { clearGuestCart, guestCartItems, loadAccountCart, saveGuestCart } from '../services/guestCart.js';
import { sellingPrice } from '../utils/productPrice.js';

function cartLine(item) {
  return item.lineId && item.lineId !== item.id ? item.lineId : item.variantId || item.id;
}

function reducer(state, action) {
  switch (action.type) {
    case 'ADD': {
      const i = state.findIndex((x) => cartLine(x) === cartLine(action.item));
      if (i >= 0) {
        if (action.transferId && state[i].wishlistTransferId === action.transferId) return state;
        const next = [...state];
        next[i] = { ...next[i], price: action.item.price ?? next[i].price, qty: next[i].qty + (action.qty || 1),
          ...(action.transferId && { wishlistTransferId: action.transferId }) };
        return next;
      }
      return [
        ...state,
        {
          ...action.item,
          lineId: cartLine(action.item),
          ...(action.transferId && { wishlistTransferId: action.transferId }),
          productId: action.item.productId ?? action.item.id,
          variantId: action.item.variantId ?? action.item.variants?.[0]?.id,
          qty: action.qty || 1,
        },
      ];
    }
    case 'REMOVE':
      return state.filter((x) => (x.lineId || x.id) !== action.id);
    case 'APPLY_ENGRAVING': {
      const index = state.findIndex((item) => (item.lineId || item.id) === action.lineId);
      if (index < 0) {
        const same = state.findIndex((item) => item.lineId === action.item.lineId);
        if (same >= 0) return state.map((item, i) => i === same ? { ...action.item, qty: item.qty + 1 } : item);
        return [...state, { ...action.item, qty: 1 }];
      }
      return state.map((item, i) => i === index ? { ...action.item, qty: item.qty } : item);
    }
    case 'REMOVE_PRODUCT':
      return state.filter(
        (item) =>
          (!action.productId || item.id !== action.productId) &&
          (!action.slug || item.slug !== action.slug),
      );
    case 'UPDATE_PRODUCT':
      return state.map((item) => {
        const product = action.product;
        if (item.id !== product.id && item.slug !== product.slug) return item;
        if (item.variantId && item.variantId !== product.variantId) return item;
        return {
          ...item,
          id: product.id ?? item.id,
          productId: product.productId ?? product.id ?? item.productId,
          variantId: product.variantId ?? item.variantId,
          name: product.name ?? item.name,
          price: sellingPrice(product) ?? item.price,
          image:
            product.image ??
            product.mainImageUrl ??
            product.primaryImageUrl ??
            item.image,
          thumb:
            product.thumbnailUrl ??
            product.image ??
            product.primaryImageUrl ??
            item.thumb,
          brand: product.brand !== undefined ? product.brand : item.brand,
          slug: product.slug ?? item.slug,
        };
      });
    case 'REPRICE':
      return state === action.items
        ? state.map((item, index) => ({ ...item, price: action.prices[index] }))
        : state;
    case 'SET_QTY':
      return state.map((x) =>
        (x.lineId || x.id) === action.id ? { ...x, qty: Math.max(1, action.qty) } : x,
      );
    case 'CLEAR':
      return [];
    case 'REPLACE':
      return action.items || [];
    default:
      return state;
  }
}

export function CartProvider({ children }) {
  const [items, dispatch] = useReducer(reducer, []);
  const { user, authReady } = useAuth();
  const userId = user?.uid || user?.id || null;
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const [readyOwner, setReadyOwner] = useState(undefined);
  const [failedOwner, setFailedOwner] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  const previousUserId = useRef(null);
  const { hasDecision, loading: consentLoading } = useConsent();
  const loadedServerCart = useRef(false);
  const isServerUpdate = useRef(false);
  const cartChannel = useRef(null);
  const latestItems = useRef(items);
  const hydratedGuestCart = useRef(false);
  const guestCartPersistence = useRef(false);
  const lastGuestWrite = useRef(null);
  const pendingActions = useRef([]);
  const remoteWhileLoading = useRef(null);
  const serverDirty = useRef(false);
  const accountController = useRef(null);
  const pendingLoad = useRef(null);

  useEffect(() => {
    latestItems.current = items;
  }, [items]);

  useEffect(() => {
    if (!hasDecision || !authReady) return undefined;
    setFailedOwner(null);
    loadedServerCart.current = false;
    remoteWhileLoading.current = null;

    if (previousUserId.current && previousUserId.current !== userId) {
      clearGuestCart();
      guestCartPersistence.current = false;
      hydratedGuestCart.current = true;
      isServerUpdate.current = true;
      latestItems.current = [];
      pendingActions.current = [];
      serverDirty.current = false;
      dispatch({ type: 'CLEAR' });
    }
    previousUserId.current = userId;

    if (!userId) {
      if (!hydratedGuestCart.current) {
        const localItems = guestCartPersistence.current ? latestItems.current : guestCartItems();
        if (!guestCartPersistence.current) lastGuestWrite.current = localItems;
        guestCartPersistence.current = localItems.length > 0;
        latestItems.current = localItems;
        dispatch({ type: 'REPLACE', items: localItems });
        hydratedGuestCart.current = true;
      }
      setReadyOwner(null);
      return undefined;
    }

    let cancelled = false;
    const controller = new AbortController();
    accountController.current = controller;
    const load = () => loadAccountCart(userId, customerApi, controller.signal)
      .then(({ items: serverCart, didMerge }) => {
        if (cancelled) return;
        guestCartPersistence.current = false;
        const actions = pendingActions.current;
        pendingActions.current = [];
        const merged = actions.reduce(reducer, (!didMerge && remoteWhileLoading.current) || serverCart);
        isServerUpdate.current = !actions.length;
        latestItems.current = merged;
        dispatch({ type: 'REPLACE', items: merged });
        loadedServerCart.current = true;
        setReadyOwner(userId);
        if (actions.length) serverDirty.current = true;
        else if (didMerge) cartChannel.current?.postMessage({ type: 'replace-state', items: merged });
      });
    // Only one tab consumes the shared guest cart at a time.
    const pending = navigator.locks?.request
      ? navigator.locks.request('daja:guest-cart-merge', { signal: controller.signal }, load)
      : load();
    pendingLoad.current = pending;
    pending.catch(error => {
      if (cancelled) return;
      if (!loadedServerCart.current) setFailedOwner(userId);
      console.error('Cart load error:', error);
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [hasDecision, authReady, userId, attempt]);

  useEffect(() => {
    if (!hasDecision || !userId) return undefined;

    return subscribePublicCatalogRealtime((event) => {
      void applyPublicProductRealtimeEvent(event);
    });
  }, [hasDecision, userId]);

  useEffect(() => {
    if (
      !hasDecision ||
      !userId ||
      typeof window === 'undefined' ||
      !('BroadcastChannel' in window)
    ) {
      return undefined;
    }

    const channel = new window.BroadcastChannel(`daja:cart:${userId}`);
    cartChannel.current = channel;
    channel.onmessage = ({ data }) => {
      if (data?.type === 'request-state') {
        if (loadedServerCart.current && !serverDirty.current) {
          channel.postMessage({ type: 'replace-state', items: latestItems.current });
        }
        return;
      }
      if (data?.type === 'replace-state' && Array.isArray(data.items)) {
        if (!loadedServerCart.current) { remoteWhileLoading.current = data.items; return; }
        if (serverDirty.current) return;
        isServerUpdate.current = true;
        dispatch({ type: 'REPLACE', items: data.items });
      }
    };
    return () => {
      if (cartChannel.current === channel) cartChannel.current = null;
      channel.close();
    };
  }, [hasDecision, userId]);

  useEffect(() => {
    const applyProductChange = (event) => {
      const change = event.detail;
      if (change?.type === 'upsert' && change.product?.id) {
        dispatch({ type: 'UPDATE_PRODUCT', product: change.product });
      }
      if (change?.type === 'delete' && change.id) {
        dispatch({ type: 'REMOVE_PRODUCT', productId: change.id });
      }
      if (change?.type === 'deleteBySlug' && change.slug) {
        dispatch({ type: 'REMOVE_PRODUCT', slug: change.slug });
      }
    };
    window.addEventListener('daja:products-changed', applyProductChange);
    return () => window.removeEventListener('daja:products-changed', applyProductChange);
  }, []);

  useEffect(() => {
    if (!hasDecision || !authReady) return undefined;
    if (isServerUpdate.current) {
      isServerUpdate.current = false;
      return;
    }

    if (userId) {
      if (!loadedServerCart.current) return;
      const controller = accountController.current;
      const t = setTimeout(() => {
        customerApi.setCart(items, { signal: controller.signal }).then(() => {
          if (latestItems.current === items && !controller.signal.aborted) {
            serverDirty.current = false;
            cartChannel.current?.postMessage({ type: 'replace-state', items });
          }
        }).catch((error) => {
          if (!controller.signal.aborted) console.error('Cart save error:', error);
        });
      }, 500);
      return () => clearTimeout(t);
    }

    if (items !== latestItems.current || !hydratedGuestCart.current || !guestCartPersistence.current) return undefined;
    if (lastGuestWrite.current !== items) {
      saveGuestCart(items);
      lastGuestWrite.current = items;
    }
    return undefined;
  }, [hasDecision, authReady, items, userId]);

  useEffect(() => {
    const flush = (event) => {
      if (userId) {
        const controller = accountController.current;
        event.detail.push(Promise.resolve(pendingLoad.current).then(() => {
          if (controller && !controller.signal.aborted && loadedServerCart.current && serverDirty.current) {
            return customerApi.setCart(latestItems.current, { signal: controller.signal });
          }
        }));
      }
    };
    window.addEventListener('daja:before-logout', flush);
    return () => window.removeEventListener('daja:before-logout', flush);
  }, [userId]);

  useEffect(() => {
    if (userId || !hasDecision || !authReady) return;
    const sync = event => {
      if (event.storageArea !== window.localStorage || (event.key !== 'cart' && event.key !== null)) return;
      const value = guestCartItems();
      lastGuestWrite.current = value;
      latestItems.current = value;
      guestCartPersistence.current = value.length > 0;
      dispatch({ type: 'REPLACE', items: value });
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [userId, hasDecision, authReady]);

  const total = useMemo(
    () => items.reduce((sum, item) => sum + item.price * item.qty, 0),
    [items],
  );
  const count = useMemo(() => items.reduce((sum, item) => sum + item.qty, 0), [items]);
  const customerDispatch = useCallback((action) => {
    if (['REPLACE', 'UPDATE_PRODUCT', 'REMOVE_PRODUCT'].includes(action?.type)) {
      dispatch(action);
      return;
    }
    const base = !userId && !hydratedGuestCart.current && !guestCartPersistence.current ? guestCartItems() : latestItems.current;
    latestItems.current = reducer(base, action);
    let persisted = false;
    if (!userId) {
      guestCartPersistence.current = true;
      persisted = saveGuestCart(latestItems.current);
      lastGuestWrite.current = persisted ? latestItems.current : null;
    } else {
      serverDirty.current = true;
      if (!loadedServerCart.current) pendingActions.current.push(action);
    }
    dispatch({ type: 'REPLACE', items: latestItems.current });
    return persisted;
  }, [userId]);

  const addWishlistItem = async (item, transferId) => {
    const controller = accountController.current;
    if (userId && (!loadedServerCart.current || !controller || controller.signal.aborted)) {
      throw new Error('Korpa još nije učitana. Pokušajte ponovo.');
    }
    const persisted = customerDispatch({ type: 'ADD', item, transferId });
    if (userId) {
      const snapshot = latestItems.current;
      await customerApi.setCart(snapshot, { signal: controller.signal });
      controller.signal.throwIfAborted();
      if (latestItems.current === snapshot) serverDirty.current = false;
    } else if (hasDecision && !persisted) {
      throw new Error('Korpa nije sačuvana. Proizvod je ostao na listi želja.');
    }
  };

  return (
    <CartCtx.Provider value={{ items, cart: items, dispatch: customerDispatch, addWishlistItem, total, count, ready: readyOwner === userId || (mounted && !consentLoading && !hasDecision && !userId), loadFailed: Boolean(userId && failedOwner === userId), retry }}>
      {children}
    </CartCtx.Provider>
  );
}
