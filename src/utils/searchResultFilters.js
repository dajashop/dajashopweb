import { rangeKey, selectionKey } from './filterConfiguration.js';

export const searchDepartments = [
  { id: 'satovi', label: 'Satovi' }, { id: 'daljinski', label: 'Daljinski' },
  { id: 'baterije', label: 'Baterije' }, { id: 'naocare', label: 'Naočare' },
];

const departmentId = 'search-department';
const stockId = 'search-stock';
const priceId = 'search-price';
const departmentKey = 'cf_' + departmentId;
const stockKey = 'cf_' + stockId;
const priceNode = { id: priceId };
const rangeParam = /^cf_(?:min|max)_/;

export function createSearchFilters(data, url, t) {
  const configuration = { filters: [] };
  const serverFacets = {};
  const byId = new Map();
  const params = new URLSearchParams();
  const department = url.get('department');
  const selected = new Set(url.getAll('filter'));

  function add(display, parent = configuration.filters) {
    if (byId.has(display.id)) return byId.get(display.id);
    const node = { visible: true, sources: [], mode: 'options', style: 'checkbox', priority: 0,
      options: [], children: [], ...display };
    parent.push(node);
    byId.set(node.id, node);
    return node;
  }
  function choices(node, options, chosen) {
    node.options = options.map(({ id, label }) => ({ id, label, visible: true, conditions: [] }));
    serverFacets[node.id] = { values: options.map(option => ({ ...option, value: option.id })), numbers: [] };
    for (const option of options) if (chosen.has(option.id)) params.append(selectionKey(node), option.id);
  }
  const groups = data?.filterGroups || [];
  const titles = new Map();
  for (const group of groups) {
    const root = group.parents?.[0] || group.display || { id: group.id, title: group.label };
    if (!titles.has(root.title)) titles.set(root.title, new Set());
    titles.get(root.title).add(root.id);
  }
  for (const group of groups) {
    let children = configuration.filters;
    const path = [...(group.parents || []), group.display || { id: group.id, title: group.label }];
    for (const [depth, display] of path.entries()) {
      let title = display.title;
      if (depth === 0 && !department && titles.get(title)?.size > 1) {
        const name = searchDepartments.find(item => display.id.startsWith(item.id + ':'))?.label;
        if (name) title = t(title) + ' · ' + t(name);
      }
      const node = add({ ...display, title }, children);
      children = node.children;
      if (node.mode === 'group') continue;
      if (node.style === 'range') {
        serverFacets[node.id] = { values: [], numbers: group.numbers || [] };
        for (const edge of ['min', 'max']) {
          const key = rangeKey(node, edge);
          if (url.has(key)) params.set(key, url.get(key));
        }
      } else choices(node, group.options, selected);
    }
  }

  const price = add({ ...priceNode, title: 'Cena', style: 'range', sources: ['price'], unit: 'RSD', open: true, priority: 10000 });
  serverFacets[priceId] = { values: [], numbers: data?.priceCeiling || url.has('min') || url.has('max')
    ? [0, Math.max(data?.priceCeiling || 0, Number(url.get('max')) || 0, Number(url.get('min')) || 0)] : [] };
  for (const edge of ['min', 'max']) if (url.has(edge)) params.set(rangeKey(price, edge), url.get(edge));

  const stock = add({ id: stockId, title: 'Dostupnost', priority: 10001, showCounts: true });
  choices(stock, [{ id: 'yes', label: 'Na stanju', count: data?.availableCount ?? 0 }], new Set([url.get('stock')]));
  const sections = add({ id: departmentId, title: 'Odeljenje', priority: 10002 });
  choices(sections, searchDepartments, new Set([department]));
  return { configuration, serverFacets, params };
}

export function clearSearchFilters(url) {
  const next = new URLSearchParams(url);
  for (const key of [...next.keys()]) {
    if (['department', 'filter', 'stock', 'min', 'max', 'page'].includes(key) || rangeParam.test(key)) next.delete(key);
  }
  return next;
}

export function applySearchFilters(url, selection) {
  const next = clearSearchFilters(url);
  const departments = selection.getAll(departmentKey);
  const department = departments.find(id => id !== url.get('department')) || departments[0];
  if (department) next.set('department', department);
  if (selection.has(stockKey)) next.set('stock', 'yes');
  for (const [key, value] of selection) {
    if (key === departmentKey || key === stockKey) continue;
    if (key === rangeKey(priceNode, 'min')) next.set('min', value);
    else if (key === rangeKey(priceNode, 'max')) next.set('max', value);
    else if (rangeParam.test(key)) {
      if (!department || key.replace(rangeParam, '').startsWith(department + ':')) next.set(key, value);
    } else if (key.startsWith('cf_') && (!department || value.startsWith(department + ':'))) next.append('filter', value);
  }
  return next;
}

export function searchRanges(url) {
  const ranges = new URLSearchParams();
  for (const [key, min] of url) {
    if (!key.startsWith('cf_min_')) continue;
    const id = key.slice(7);
    const max = url.get('cf_max_' + id);
    if (max !== null) ranges.set(id, min + ',' + max);
  }
  ranges.sort();
  return ranges.toString() || undefined;
}
