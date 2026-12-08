export const designCategories = ['All', 'BX', 'UX', 'Web', 'CIP', 'Video', 'Package'];
export function designCategoryHash(category) {
  return '#design' + (designCategories.includes(category) && category !== 'All' ? '?category=' + encodeURIComponent(category) : '');
}
export function readDesignRoute(hash) {
  const [path, query = ''] = hash.split('?');
  if (path === '#design') {
    const selected = new URLSearchParams(query).get('category');
    return { type: 'grid', category: designCategories.includes(selected) ? selected : 'All' };
  }
  if (path.startsWith('#design/')) return { type: 'project', slug: path.slice('#design/'.length) };
  return null;
}
