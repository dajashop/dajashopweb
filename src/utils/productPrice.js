// Detail responses include the effective price and a regularPrice. Listing
// responses keep the regular amount in price and send the discount separately.
export function sellingPrice(product) {
  if (product.salePrice != null && Date.parse(product.saleValidUntil) <= Date.now()) {
    return product.regularPrice ?? product.price;
  }
  return product.salePrice ?? product.price;
}
