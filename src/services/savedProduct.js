import { catalogApi } from './dajaPlatform.js';
import { isProcurementUnavailable } from '../utils/productAvailability.js';
import { batteryQuantityOptions } from '../utils/batteryPackaging.js';
import { sellingPrice } from '../utils/productPrice.js';

export async function confirmSavedProduct(item, signal) {
  const unavailable = 'Proizvod trenutno nije dostupan.';
  if (!item.slug) throw new Error(unavailable);
  const read = (slug, variant) => catalogApi.getProductBySlug(slug, { variant, refresh: true, signal });
  let product;
  try {
    try {
      product = await read(item.slug, item.variantId);
    } catch (error) {
      if (error.status !== 404 || !item.variantId) throw error;
      // Only the unqualified product URL can report a renamed slug.
      const old = await read(item.slug);
      if (!old?.redirectTo) throw error;
      product = old;
    }
    if (product?.redirectTo) {
      const slug = product.redirectTo.split('/').filter(Boolean).pop();
      if (slug && slug !== item.slug) product = await read(slug, item.variantId);
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error([404, 410].includes(error.status) ? unavailable : 'Cena i dostupnost nisu potvrđene. Pokušajte ponovo.');
  }
  if (product?._catalogStale) throw new Error('Cena i dostupnost nisu potvrđene. Pokušajte ponovo.');
  if (!item.variantId && product?.variants?.length > 1) {
    throw new Error('Otvorite proizvod i izaberite varijantu koju želite.');
  }
  if (!product?.variantId || product.id !== (item.productId || item.id) ||
      (item.variantId && item.variantId !== product.variantId) ||
      product.published === false || product.isVisible === false || isProcurementUnavailable(product)) {
    throw new Error(unavailable);
  }
  return product;
}

export function confirmedCartItem(saved, product, cart, qty) {
  if (batteryQuantityOptions(product).length) {
    const inCart = cart.reduce((total, item) =>
      total + ((item.variantId === product.variantId || (!item.variantId && item.id === product.id)) ? item.qty : 0), 0);
    if (inCart + qty > product.availableQuantity) throw new Error('Nema dovoljno baterija za izabranu količinu.');
  }
  return { ...saved, id: product.id, productId: product.id, variantId: product.variantId,
    name: product.name, brand: product.brand, slug: product.slug, price: sellingPrice(product),
    image: product.images?.[0]?.url || product.mainImageUrl || product.image || saved.image,
    thumb: product.thumbnailUrl || saved.thumb };
}
