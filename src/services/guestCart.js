import { readStoredValue, removeStoredValue, writeStoredValue } from './consentStorage.js';

let volatileGuest = null;
const pendingInMemory = new Map();

function read(key) {
  try {
    const value = JSON.parse(readStoredValue(key) || 'null');
    if (Array.isArray(value)) return { items: value };
    return value?.mergeId && Array.isArray(value.items) ? value : null;
  } catch { return null; }
}

export const guestCartItems = () => (volatileGuest || read('cart'))?.items || [];

export function saveGuestCart(items) {
  const guest = volatileGuest?.items === items ? volatileGuest : { mergeId: crypto.randomUUID(), items };
  const saved = writeStoredValue('cart', JSON.stringify(guest));
  volatileGuest = saved ? null : guest;
  return saved;
}

export function clearGuestCart() {
  volatileGuest = null;
  removeStoredValue('cart');
}

// Stage the guest snapshot for its owner before releasing shared storage.
// A retry reuses its receipt even if the server committed before disconnect.
export async function loadAccountCart(userId, api, signal) {
  const key = 'daja:pending-cart:' + userId;
  let merged;
  const recover = async pending => {
    const result = await api.mergeCart(pending, { signal });
    signal.throwIfAborted();
    if (read(key)?.mergeId === pending.mergeId) removeStoredValue(key);
    if (pendingInMemory.get(key)?.mergeId === pending.mergeId) pendingInMemory.delete(key);
    if (read('cart')?.mergeId === pending.mergeId) removeStoredValue('cart');
    if (volatileGuest?.mergeId === pending.mergeId) volatileGuest = null;
    return result;
  };
  const pending = read(key) || pendingInMemory.get(key);
  if (pending) merged = await recover(pending);
  let guest = volatileGuest || read('cart');
  if (guest?.items.length) {
    if (!guest.mergeId) {
      saveGuestCart(guest.items);
      guest = volatileGuest || read('cart');
    }
    if (guest) {
      pendingInMemory.set(key, guest);
      if (writeStoredValue(key, JSON.stringify(guest)) && read('cart')?.mergeId === guest.mergeId) {
        removeStoredValue('cart');
      }
      if (volatileGuest?.mergeId === guest.mergeId) volatileGuest = null;
      merged = await recover(guest);
    }
  }
  return { items: merged ?? await api.getCart({ signal }), didMerge: merged !== undefined };
}
