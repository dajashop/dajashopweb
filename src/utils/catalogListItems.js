import { sellingPrice } from './productPrice.js';

function matchesProduct(item, id, slug) {
  return (id != null && (item.id === id || item.productId === id)) ||
    (Boolean(slug) && item.slug === slug);
}

export function removeCatalogProduct(items, id, slug) {
  const remaining = items.filter(item => !matchesProduct(item, id, slug));
  return remaining.length === items.length ? items : remaining;
}

export function updateCatalogProduct(items, product) {
  let next = items;
  items.forEach((item, index) => {
    if (!matchesProduct(item, product.id, product.slug)) return;
    if (item.variantId && item.variantId !== product.variantId) return;

    const fields = {
      id: product.id ?? item.id,
      productId: product.productId ?? product.id ?? item.productId,
      variantId: product.variantId ?? item.variantId,
      name: product.name ?? item.name,
      price: sellingPrice(product) ?? item.price,
      image: product.image ?? product.mainImageUrl ?? product.primaryImageUrl ?? item.image,
      thumb: product.thumbnailUrl ?? product.image ?? product.primaryImageUrl ?? item.thumb,
      brand: product.brand !== undefined ? product.brand : item.brand,
      slug: product.slug ?? item.slug,
    };
    if (Object.keys(fields).every(key => fields[key] === item[key])) return;

    if (next === items) next = [...items];
    next[index] = { ...item, ...fields };
  });
  return next;
}
