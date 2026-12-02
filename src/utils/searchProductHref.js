export function searchProductHref(product) {
  const path = '/product/' + encodeURIComponent(product.slug);
  return product.variantId ? path + '?variant=' + encodeURIComponent(product.variantId) : path;
}

export function searchProductLabel(product) {
  const name = product.name || product.sku || product.slug;
  return product.brand && !name.toLowerCase().startsWith(product.brand.toLowerCase())
    ? product.brand + ' ' + name : name;
}
