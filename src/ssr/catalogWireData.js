
function packCondition(condition) {
  return typeof condition.source === 'string' && Array.isArray(condition.values) &&
    Object.keys(condition).length === 2 ? [condition.source, condition.values] : condition;
}

function packOption(option) {
  const { id, label, conditions, visible, color, image, ...extra } = option;
  if (typeof id !== 'string' || typeof label !== 'string' || !Array.isArray(conditions) ||
      typeof visible !== 'boolean' || typeof color !== 'string' || typeof image !== 'string') return option;
  if (!visible) extra.visible = false;
  if (color) extra.color = color;
  if (image) extra.image = image;
  const row = [id, label, conditions.map(packCondition)];
  if (Object.keys(extra).length) row.push(extra);
  return row;
}

function unpackOption(row) {
  if (!Array.isArray(row)) return row;
  const [id, label, conditions, extra] = row;
  return {
    id, label, visible: true, color: '', image: '',
    conditions: conditions.map(condition => Array.isArray(condition)
      ? { source: condition[0], values: condition[1] } : condition),
    ...extra,
  };
}

function mapNodes(nodes, mapOption) {
  return nodes.map(node => ({
    ...node,
    ...(Array.isArray(node.options) ? { options: node.options.map(mapOption) } : {}),
    ...(Array.isArray(node.children) ? { children: mapNodes(node.children, mapOption) } : {}),
  }));
}

function optionsByNode(nodes, index = new Map()) {
  for (const node of nodes) {
    if (node.options?.length) index.set(node.id, node.options);
    if (node.children?.length) optionsByNode(node.children, index);
  }
  return index;
}

function mapFacets(facets, nodes, mapValues) {
  const options = optionsByNode(nodes);
  return Object.fromEntries(Object.entries(facets).map(([id, facet]) => [
    id, { ...facet, values: mapValues(facet.values, options.get(id) ?? []) },
  ]));
}

function packFacetValues(values, options) {
  const indices = new Map(options.map((option, index) => [option.id, index]));
  return values.map(value => {
    const index = indices.get(value.value);
    const option = options[index];
    if (option && Object.keys(value).length === 5 && value.label === option.label &&
        value.color === option.color && value.image === option.image) return [index, value.count];
    return value;
  });
}

function unpackFacetValues(values, options) {
  return values.map(value => {
    if (!Array.isArray(value)) return value;
    const [index, count] = value;
    const { id, label, color, image } = options[index];
    return { value: id, label, color, image, count };
  });
}

// The browser restores the same renderer data before hydrating, with no additional request.
export function packCatalogPageData(data) {
  const departments = Object.keys(data.filters ?? {});
  const department = departments[0];
  const configuration = data.filters?.[department];
  if (departments.length !== 1 || !configuration?.filters || !data.catalogPage?.facets) return data;
  return {
    ...data,
    catalogWireFormat: 1,
    filters: { [department]: { ...configuration, filters: mapNodes(configuration.filters, packOption) } },
    catalogPage: { ...data.catalogPage, facets: mapFacets(data.catalogPage.facets, configuration.filters, packFacetValues) },
  };
}

export function unpackCatalogPageData(data) {
  if (data?.catalogWireFormat !== 1) return data;
  const { catalogWireFormat: _version, ...page } = data;
  const [department, configuration] = Object.entries(page.filters)[0];
  const filters = mapNodes(configuration.filters, unpackOption);
  return {
    ...page,
    filters: { [department]: { ...configuration, filters } },
    catalogPage: { ...page.catalogPage, facets: mapFacets(page.catalogPage.facets, filters, unpackFacetValues) },
  };
}
