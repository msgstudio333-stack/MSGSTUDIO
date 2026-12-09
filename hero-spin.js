import { HERO_FRAME_MS, HERO_OBJECT_COUNT, HERO_LINE_COUNT, clamp, createLayerProfiles, pointerRoll, followAngle, addSpinImpulse, advanceSpin, layerFrame, canvasLayout, drawHeroFrame } from './hero-spin-model.js';

export function initHeroSpin(root, { win = window, doc = document } = {}) {
  const stage = root.querySelector('[data-hero-spin-stage]');
  const canvas = stage?.querySelector('canvas');
  const toggle = root.querySelector('[data-hero-motion-toggle]');
  let context;
  try { context = canvas?.getContext('2d'); } catch { /* Keep the Rhino SVG fallback. */ }
  if (!stage || !context || !toggle) return null;
  const policy = win.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = win.matchMedia('(hover: hover) and (pointer: fine)');
  const profiles = createLayerProfiles();
  let roll = 0, targetRoll = 0;
  let spin = { angle: 0, velocity: 0 }, lastPointerX = null;
  let visible = !win.IntersectionObserver, pageActive = true, paused = false, destroyed = false;
  let ready = false, failed = false, frameId = 0, lastPaint = null, elapsed = 0;
  let layout = canvasLayout(1, 1), bounds = null;
  const cleanups = [];
  function listen(node, event, handler, options) {
    node.addEventListener(event, handler, options);
    cleanups.push(() => node.removeEventListener(event, handler, options));
  }
  // Navigation overlays keep the hero moving; the separate design route still suspends it.
  const blocked = () => doc.body.classList.contains('design-open');
  const runnable = () => ready && !failed && !destroyed && !paused && !policy.matches && visible && pageActive && !doc.hidden && !blocked();
  function stop() {
    if (frameId) win.cancelAnimationFrame(frameId);
    frameId = 0;
    lastPaint = null;
    lastPointerX = null;
  }
  function draw() {
    try {
      drawHeroFrame(context, profiles.map(profile => layerFrame(profile, elapsed, roll, spin.angle)), layout);
      return true;
    } catch {
      failed = true;
      return false;
    }
  }
  function measure() {
    bounds = stage.getBoundingClientRect();
    lastPointerX = null;
    layout = canvasLayout(bounds.width, bounds.height, win.devicePixelRatio || 1);
    if (canvas.width !== layout.pixelWidth) canvas.width = layout.pixelWidth;
    if (canvas.height !== layout.pixelHeight) canvas.height = layout.pixelHeight;
    if (ready && !policy.matches && !draw()) reconcile();
  }
  function frame(now) {
    frameId = 0;
    if (!runnable()) { reconcile(); return; }
    const delta = lastPaint === null ? 0 : now - lastPaint;
    if (lastPaint === null || delta >= HERO_FRAME_MS - .5) {
      const dt = Math.max(0, delta / 1000);
      elapsed += dt;
      roll = followAngle(roll, targetRoll, dt);
      spin = advanceSpin(spin, dt);
      draw();
      if (failed) { reconcile(); return; }
      lastPaint = now;
    }
    frameId = win.requestAnimationFrame(frame);
  }
  function boot() {
    if (ready || failed || destroyed || policy.matches || !visible || doc.hidden || !pageActive || blocked()) return;
    ready = true;
    measure();
  }
  function reconcile() {
    if (destroyed) return;
    boot();
    const animated = ready && !failed && !policy.matches;
    root.dataset.heroMode = animated ? 'animated' : 'static';
    canvas.hidden = !animated;
    toggle.hidden = !animated;
    toggle.setAttribute('aria-pressed', String(paused));
    toggle.setAttribute('aria-label', paused ? '배경 애니메이션 재생' : '배경 애니메이션 일시정지');
    root.dataset.heroMotion = policy.matches ? 'reduced' : failed ? 'static' : !ready ? 'loading' : paused ? 'paused' : runnable() ? 'running' : 'suspended';
    if (runnable()) {
      if (!frameId) frameId = win.requestAnimationFrame(frame);
    } else stop();
  }
  function resetPointer() { targetRoll = 0; lastPointerX = null; }
  function pointerMove(event) {
    if (!runnable() || !finePointer.matches || event.pointerType === 'touch') return;
    if (event.target.closest?.('a,button,input,textarea,select')) { resetPointer(); return; }
    if (!bounds) measure();
    const pointerX = clamp(event.clientX - bounds.left, 0, bounds.width);
    if (lastPointerX !== null) spin = addSpinImpulse(spin, pointerX - lastPointerX, bounds.width);
    lastPointerX = pointerX;
    targetRoll = pointerRoll(event.clientX - bounds.left - bounds.width / 2, event.clientY - bounds.top - bounds.height / 2, targetRoll);
  }
  listen(root, 'pointerenter', event => {
    if (visible) bounds = stage.getBoundingClientRect();
    lastPointerX = runnable() && finePointer.matches && event.pointerType !== 'touch' && Number.isFinite(event.clientX)
      ? clamp(event.clientX - bounds.left, 0, bounds.width) : null;
  }, { passive: true });
  listen(root, 'pointermove', pointerMove, { passive: true });
  listen(root, 'pointerleave', resetPointer, { passive: true });
  listen(toggle, 'click', () => { paused = !paused; resetPointer(); reconcile(); });
  listen(doc, 'visibilitychange', () => { resetPointer(); reconcile(); });
  listen(win, 'pagehide', () => { pageActive = false; reconcile(); });
  listen(win, 'pageshow', () => { pageActive = true; measure(); reconcile(); });
  listen(win, 'scroll', () => { if (visible) bounds = stage.getBoundingClientRect(); lastPointerX = null; }, { passive: true });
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
  const mutation = win.MutationObserver ? new win.MutationObserver(() => { if (blocked()) resetPointer(); reconcile(); }) : null;
  mutation?.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
  root.dataset.heroLayerCount = String(profiles.length);
  root.dataset.heroObjectCount = String(HERO_OBJECT_COUNT);
  root.dataset.heroLineCount = String(HERO_LINE_COUNT);
  root.dataset.heroModel = 'rhino';
  measure();
  reconcile();
  return {
    get elapsed() { return elapsed; },
    get roll() { return roll; },
    get extraSpin() { return spin.angle; },
    get spinVelocity() { return spin.velocity; },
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
