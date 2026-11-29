export const searchDepartments = [
  { id: 'satovi', label: 'Satovi', path: '/catalog' },
  { id: 'naocare', label: 'Naočare', path: '/naocare' },
  { id: 'daljinski', label: 'Daljinski', path: '/daljinski' },
  { id: 'baterije', label: 'Baterije', path: '/baterije' },
];
export function searchProductHref(product) {
  const path = '/product/' + encodeURIComponent(product.slug);
  return product.variantId ? path + '?variant=' + encodeURIComponent(product.variantId) : path;
}
export function searchHref(q, department, literal) {
  const params = new URLSearchParams({ q: q.trim() });
  if (department) params.set('department', department);
  if (literal) params.set('literal', 'yes');
  return '/search?' + params;
}
