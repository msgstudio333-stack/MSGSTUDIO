// Only the public GitHub Pages build reads across origins. Never forward a session.
export const pages = location.origin === 'https://msgstudio333-stack.github.io';
const host = 'https://msgstudio.workspace-478582.chatgpt.site';
const root = new URL('./', import.meta.url);
export const shared = pages ? './msgstudio-review-site/studio/shared/' : '/shared/';
export const mediaURL = path => pages && path?.startsWith('/media/') ? host + path : path;
export function publicFetch(path, options) {
  if (!pages) return fetch(path, options);
  if (!/^\/api\/(?:site|news(?:\/[a-z0-9-]+)?)(?:\?|$)/.test(path)) throw Error('공개 API만 연결할 수 있습니다.');
  return fetch(host + path, {...options, credentials:'omit', redirect:'error'});
}
let snapshot;
export function siteData() {
  return snapshot ??= publicFetch('/api/site', {cache:'no-store', signal:AbortSignal.timeout(5000)})
    .then(response => {
      if (!response.ok) throw Error('CMS 연결 실패');
      return response.json();
    });
}

const routes = {'/':'', '/about/':'about.html', '/content/':'tasty-content.html',
  '/goods/':'tasty-goods.html', '/contact/':'contact.html', '/news/':'news.html'};
export function pageURL(path) {
  if (!pages || !/^\/(?!\/)/.test(path)) return path;
  const url = new URL(path, host);
  if (url.origin !== host) return '#';
  const article = url.pathname.match(/^\/news\/([a-z0-9-]+)\/?$/);
  if (article) return root.href + 'news.html?article=' + article[1];
  if (!Object.hasOwn(routes, url.pathname)) return url.href;
  return root.href + routes[url.pathname] + url.search + url.hash;
}
export function updateLinks(scope) {
  for (const link of scope.querySelectorAll('a[href^="/"],form[action^="/"]')) {
    const attr = link.matches('form') ? 'action' : 'href';
    link.setAttribute(attr, pageURL(link.getAttribute(attr)));
  }
}
// Rewrite only generated, already escaped CMS attributes, after media validation.
export function publicMarkup(html) {
  return pages ? html.replace(/ (src|data-src|poster)="\/media\//g, ' $1="' + host + '/media/')
    .replace(/ href="\/work\//g, ' href="' + host + '/work/') : html;
}
export async function initNavigation(menu) {
  const nav = menu.querySelector('.menu-nav');
  const source = nav.outerHTML;
  updateLinks(document);
  const [{menus}, {renderNavigation}] = await Promise.all([
    siteData(), import('./msgstudio-review-site/worker/navigation.mjs')
  ]);
  const route = Object.keys(routes).find(key => routes[key] === location.pathname.split('/').pop());
  const template = document.createElement('template');
  template.innerHTML = renderNavigation(source, menus, route);
  const next = template.content.querySelector('.menu-nav');
  updateLinks(next);
  nav.replaceChildren(...next.childNodes);
}
