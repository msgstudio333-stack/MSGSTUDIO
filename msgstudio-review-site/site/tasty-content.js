(() => {
  'use strict';
  document.querySelectorAll('[data-year]').forEach(node => { node.textContent = new Date().getFullYear(); });
  const filters = [...document.querySelectorAll('[data-content-filter]')];
  const cards = [...document.querySelectorAll('[data-content-kind]')];
  const grid = document.querySelector('.content-format-grid');
  const status = document.querySelector('[data-content-status]');
  const labels = { all:'전체', education:'교육', youtube:'YouTube', instatoon:'인스타툰' };
  for (const button of filters) button.addEventListener('click', () => {
    const selected = button.dataset.contentFilter;
    let count = 0;
    for (const card of cards) {
      card.hidden = selected !== 'all' && card.dataset.contentKind !== selected;
      if (!card.hidden) count++;
    }
    for (const option of filters) option.setAttribute('aria-pressed', String(option === button));
    grid.classList.toggle('is-filtered', selected !== 'all');
    status.textContent = `${labels[selected]} 콘텐츠 ${count}개 형식을 표시합니다.`;
  });
  document.querySelector('.content-filters').hidden = false;

  // Direct menu links reveal the matching native disclosure without hiding content.
  const series = [...document.querySelectorAll('.content-series-item')];
  function followSeries() {
    const target = series.find(item => `#${item.id}` === location.hash);
    if (!target) return;
    for (const item of series) item.open = item === target;
    requestAnimationFrame(() => target.scrollIntoView({ block:'start', behavior:'instant' }));
  }
  followSeries();
  window.addEventListener('hashchange', followSeries);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (!window.IntersectionObserver || reduced.matches) return;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    }
  }, { threshold:.08 });
  document.querySelectorAll('[data-content-reveal]').forEach(node => observer.observe(node));
  document.documentElement.classList.add('content-motion');
  reduced.addEventListener('change', event => {
    if (event.matches) {
      document.documentElement.classList.remove('content-motion');
      observer.disconnect();
    }
  });
})();
