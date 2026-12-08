import { HERO_SLICES, HERO_FRAME_MS, HERO_OBJECT_COUNT, clamp, createLayerProfiles, followPointer, layerFrame, canvasLayout, drawHeroFrame } from './hero-spin-model.js';

function loadImage(src, win) {
  return new Promise((resolve, reject) => {
    const image = new win.Image();
    image.decoding = 'async';
    image.onload = () => image.naturalWidth && image.naturalHeight ? resolve(image) : reject(new Error('Empty SVG'));
    image.onerror = () => reject(new Error('SVG unavailable'));
    image.src = src;
  });
}
export function initHeroSpin(root, { win = window, doc = document, imageLoader = src => loadImage(src, win) } = {}) {
  const stage = root.querySelector('[data-hero-spin-stage]');
  const canvas = stage?.querySelector('canvas');
  const toggle = root.querySelector('[data-hero-motion-toggle]');
  const context = canvas?.getContext('2d');
  if (!stage || !context || !toggle) return null;
  const policy = win.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = win.matchMedia('(hover: hover) and (pointer: fine)');
  const profiles = createLayerProfiles();
  const pointers = profiles.map(() => ({ x: 0, y: 0 }));
  const target = { x: 0, y: 0 };
  let visible = !win.IntersectionObserver, pageActive = true, paused = false, destroyed = false;
  let images = null, loading = null, failed = false, frameId = 0, lastPaint = null, elapsed = 0;
  let layout = canvasLayout(1, 1), bounds = null;
  const cleanups = [];
  function listen(node, event, handler, options) {
    node.addEventListener(event, handler, options);
    cleanups.push(() => node.removeEventListener(event, handler, options));
  }
  const blocked = () => doc.body.classList.contains('menu-open') || doc.body.classList.contains('design-open');
  const runnable = () => images && !failed && !destroyed && !paused && !policy.matches && visible && pageActive && !doc.hidden && !blocked();
  function stop() {
    if (frameId) win.cancelAnimationFrame(frameId);
    frameId = 0;
    lastPaint = null;
  }
  function draw() {
    if (!images) return;
    drawHeroFrame(context, images, profiles.map((profile, index) => layerFrame(profile, elapsed, pointers[index])), layout);
  }
  function measure() {
    bounds = stage.getBoundingClientRect();
    layout = canvasLayout(bounds.width, bounds.height, win.devicePixelRatio || 1);
    if (canvas.width !== layout.pixelWidth) canvas.width = layout.pixelWidth;
    if (canvas.height !== layout.pixelHeight) canvas.height = layout.pixelHeight;
    if (images && !policy.matches) draw();
  }
  function frame(now) {
    frameId = 0;
    if (!runnable()) { reconcile(); return; }
    const delta = lastPaint === null ? 0 : now - lastPaint;
    if (lastPaint === null || delta >= HERO_FRAME_MS - .5) {
      const dt = Math.min(delta / 1000, .05);
      elapsed += dt;
      profiles.forEach((profile, index) => {
        pointers[index].x = followPointer(pointers[index].x, target.x, dt, profile.lag);
        pointers[index].y = followPointer(pointers[index].y, target.y, dt, profile.lag);
      });
      draw();
      lastPaint = now;
    }
    frameId = win.requestAnimationFrame(frame);
  }
  function boot() {
    if (loading || images || failed || destroyed || policy.matches || !visible || doc.hidden || !pageActive) return;
    loading = Promise.all(HERO_SLICES.map(slice => imageLoader(slice.src)));
    loading.then(result => {
      if (destroyed) return;
      images = result;
      measure();
      reconcile();
    }).catch(() => {
      if (destroyed) return;
      failed = true;
      reconcile();
    });
  }
  function reconcile() {
    if (destroyed) return;
    const animated = !!images && !failed && !policy.matches;
    root.dataset.heroMode = animated ? 'animated' : 'static';
    canvas.hidden = !animated;
    toggle.hidden = !animated;
    toggle.setAttribute('aria-pressed', String(paused));
    toggle.setAttribute('aria-label', paused ? '배경 애니메이션 재생' : '배경 애니메이션 일시정지');
    root.dataset.heroMotion = policy.matches ? 'reduced' : failed ? 'static' : !images ? 'loading' : paused ? 'paused' : runnable() ? 'running' : 'suspended';
    if (runnable()) {
      if (!frameId) frameId = win.requestAnimationFrame(frame);
    } else stop();
    boot();
  }
  function resetPointer() { target.x = 0; target.y = 0; }
  function pointerMove(event) {
    if (!runnable() || !finePointer.matches || event.pointerType === 'touch') return;
    if (event.target.closest?.('a,button,input,textarea,select')) { resetPointer(); return; }
    if (!bounds) measure();
    target.x = clamp((event.clientX - bounds.left) / Math.max(1, bounds.width) * 2 - 1, -1, 1);
    target.y = clamp((event.clientY - bounds.top) / Math.max(1, bounds.height) * 2 - 1, -1, 1);
  }
  listen(root, 'pointerenter', () => { if (visible) bounds = stage.getBoundingClientRect(); }, { passive: true });
  listen(root, 'pointermove', pointerMove, { passive: true });
  listen(root, 'pointerleave', resetPointer, { passive: true });
  listen(toggle, 'click', () => { paused = !paused; resetPointer(); reconcile(); });
  listen(doc, 'visibilitychange', () => { resetPointer(); reconcile(); });
  listen(win, 'pagehide', () => { pageActive = false; reconcile(); });
  listen(win, 'pageshow', () => { pageActive = true; measure(); reconcile(); });
  listen(win, 'scroll', () => { if (visible) bounds = stage.getBoundingClientRect(); }, { passive: true });
  listen(policy, 'change', () => { resetPointer(); reconcile(); });
  listen(finePointer, 'change', resetPointer);
  const resize = win.ResizeObserver ? new win.ResizeObserver(measure) : null;
  resize?.observe(stage);
  if (!resize) listen(win, 'resize', measure, { passive: true });
  const intersection = win.IntersectionObserver ? new win.IntersectionObserver(entries => {
    visible = entries.some(entry => entry.isIntersecting);
    resetPointer();
    if (visible) measure();
    reconcile();
  }, { threshold: 0 }) : null;
  intersection?.observe(root);
  const mutation = win.MutationObserver ? new win.MutationObserver(() => { resetPointer(); reconcile(); }) : null;
  mutation?.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
  root.dataset.heroLayerCount = String(profiles.length);
  root.dataset.heroObjectCount = String(HERO_OBJECT_COUNT);
  measure();
  reconcile();
  return {
    get elapsed() { return elapsed; },
    get state() { return root.dataset.heroMotion; },
    get layerCount() { return profiles.length; },
    destroy() {
      destroyed = true;
      stop();
      cleanups.forEach(cleanup => cleanup());
      resize?.disconnect(); intersection?.disconnect(); mutation?.disconnect();
      canvas.hidden = true; toggle.hidden = true;
      root.dataset.heroMode = 'static'; root.dataset.heroMotion = 'static';
    }
  };
}
if (typeof document !== 'undefined') {
  const hero = document.querySelector('[data-hero-spin]');
  if (hero) initHeroSpin(hero);
}
