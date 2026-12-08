(() => {
  'use strict';
  document.querySelectorAll('[data-year]').forEach(node => { node.textContent = new Date().getFullYear(); });
  const cards = [...document.querySelectorAll('[data-goods-kind]')];
  const filters = [...document.querySelectorAll('[data-goods-filter]')];
  const status = document.querySelector('[data-goods-status]');
  const labels = { all:'전체', paper:'Paper', lifestyle:'Lifestyle', graphic:'Graphic' };
  for (const button of filters) button.addEventListener('click', () => {
    const selected = button.dataset.goodsFilter;
    for (const card of cards) card.hidden = selected !== 'all' && card.dataset.goodsKind !== selected;
    for (const option of filters) option.setAttribute('aria-pressed', String(option === button));
    status.textContent = `${labels[selected]} 콘셉트 ${cards.filter(card => !card.hidden).length}개를 표시합니다.`;
  });
  document.querySelector('.goods-filters').hidden = false;

  // Native details remain usable without JS or dialog support.
  const preview = document.querySelector('#goods-preview');
  const close = preview.querySelector('.goods-preview-close');
  const title = preview.querySelector('#goods-preview-title');
  const image = preview.querySelector('[data-goods-preview-image]');
  const story = preview.querySelector('[data-goods-preview-story]');
  let opener = null;
  if (typeof preview.showModal === 'function') {
    for (const product of document.querySelectorAll('[data-goods-product]')) {
      const summary = product.querySelector('summary');
      summary.setAttribute('aria-haspopup', 'dialog');
      summary.setAttribute('aria-controls', 'goods-preview');
      summary.addEventListener('click', event => {
        event.preventDefault();
        opener = summary;
        title.textContent = product.querySelector('h3').textContent;
        const name = document.createElement('h3');
        name.className = 'goods-preview-name'; name.textContent = title.textContent;
        image.replaceChildren(product.querySelector('img').cloneNode(true));
        story.replaceChildren(name, product.querySelector('.goods-product-story').cloneNode(true));
        preview.showModal();
        document.body.classList.add('goods-preview-open');
        close.focus({ preventScroll:true });
      });
    }
    close.addEventListener('click', () => preview.close());
    preview.addEventListener('close', () => {
      document.body.classList.remove('goods-preview-open');
      image.replaceChildren(); story.replaceChildren();
      opener?.focus({ preventScroll:true });
      opener = null;
    });
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (!window.IntersectionObserver || reduced.matches) return;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      entry.target.classList.add('is-visible'); observer.unobserve(entry.target);
    }
  }, { threshold:.08 });
  document.querySelectorAll('[data-goods-reveal]').forEach(node => observer.observe(node));
  document.documentElement.classList.add('goods-motion');
  reduced.addEventListener('change', event => {
    if (event.matches) { document.documentElement.classList.remove('goods-motion'); observer.disconnect(); }
  });
})();
