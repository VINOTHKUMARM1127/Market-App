export function serviceTree(categories, products) {
  const services = categories.filter(row => row.is_active && row.item_type === 'service');
  const byId = new Map(services.map(row => [row.id, { ...row, children: [], direct: [] }]));
  const roots = [];
  for (const node of byId.values()) {
    const parent = byId.get(node.parent_id);
    if (!node.parent_id) roots.push(node);
    else if (parent && parent.section_id === node.section_id && parent !== node) parent.children.push(node);
  }
  for (const product of products) {
    const parent = byId.get(product.category_id);
    if (parent && parent.section_id === product.section_id && product.is_active) parent.direct.push(product);
  }
  return { roots, byId };
}

export function serviceRoute(node) {
  return node.children.length || node.direct.length
    ? ['ServiceSubcategories', { categoryId: node.id, title: node.name, sectionId: node.section_id }]
    : ['ServiceRequest', { serviceId: node.id }];
}

export function backFromService(navigation, root) {
  if (navigation.getState().index > 0) navigation.goBack();
  else navigation.navigate('HomeTab', { screen: root ? 'Home' : 'ServiceCategories' });
}
