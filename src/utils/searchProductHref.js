export function searchProductHref(product) {
  const path = '/product/' + encodeURIComponent(product.slug);
  return product.variantId ? path + '?variant=' + encodeURIComponent(product.variantId) : path;
}
