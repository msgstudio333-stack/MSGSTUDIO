// Keep previously shared Contact anchors working after moving the page.
function followContactPage(){ if(location.hash === '#contact') location.replace('/contact/');
  if(location.hash === '#content') location.replace('/content/');
  if(location.hash === '#goods') location.replace('/goods/'); }
followContactPage();
window.addEventListener('hashchange', followContactPage);

// SVG는 원본의 고유 크기를 유지하고, 부모 영역에 맞춰 균일 배율로 표시합니다.
const assetObserver = new ResizeObserver((entries) => {
  entries.forEach(({ target }) => {
    const image = target.querySelector('img');
    const sourceWidth = Number(image.getAttribute('width'));
    image.style.transform = `scale(${target.clientWidth / sourceWidth})`;
  });
});
document.querySelectorAll('.figma-asset').forEach((asset) => assetObserver.observe(asset));

const filterButtons = [...document.querySelectorAll('[data-filter]')];
const count = document.querySelector('.work-count');
const emptyState = document.querySelector('.empty-state');
function filterProjects(category) {
  filterButtons.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.filter === category));
  });
  let visibleCount = 0;
  document.querySelectorAll('#design-preview .project').forEach((project) => {
    const matches = category === 'All' || project.dataset.category === category;
    project.hidden = !matches;
    if (matches) visibleCount += 1;
  });
  count.textContent = `${visibleCount} ${visibleCount === 1 ? 'project' : 'projects'}`;
  emptyState.hidden = visibleCount !== 0;
}
filterButtons.forEach((button) => button.addEventListener('click', () => filterProjects(button.dataset.filter)));
document.addEventListener('msg:projects-updated',()=>filterProjects(filterButtons.find(button=>button.getAttribute('aria-pressed')==='true')?.dataset.filter??'All'));
document.querySelector('[data-reset-filter]').addEventListener('click', () => {
  filterProjects('All');
  filterButtons[0].focus();
});

// Design 목록과 프로젝트 주소는 design.js에서 관리합니다.
document.querySelectorAll('[data-year]').forEach((element) => {
  element.textContent = new Date().getFullYear();
});

// Keep the home-page top anchor in the viewport once the visitor scrolls down.
(() => {
  const anchor = document.querySelector('.scroll-top-anchor');
  const home = document.querySelector('#home');
  if (!anchor || !home) return;
  let frame = 0;
  function update() {
    frame = 0;
    anchor.hidden = window.scrollY < 240 || document.body.classList.contains('menu-open') || document.body.classList.contains('design-open');
  }
  function requestUpdate() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  window.addEventListener('scroll', requestUpdate, { passive: true });
  window.addEventListener('pageshow', requestUpdate);
  new MutationObserver(requestUpdate).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  anchor.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // Native #home navigation preserves hash routing and the reduced-motion CSS.
    const hadTabIndex = home.hasAttribute('tabindex');
    if (!hadTabIndex) home.setAttribute('tabindex', '-1');
    home.focus({ preventScroll: true });
    if (!hadTabIndex) home.addEventListener('blur', () => home.removeAttribute('tabindex'), { once: true });
  });
  update();
})();
