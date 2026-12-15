// Smooth vertical wheel input only. Keep the browser's real scroll position.
(() => {
  'use strict';
  const lerp = 0.07;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(any-pointer: fine)');
  const root = document.scrollingElement;
  if (!root) return;

  let motion = null;
  function stop() {
    if (motion) cancelAnimationFrame(motion.frame);
    motion = null;
  }

  function activePage() {
    if (document.hidden || reduced.matches || !finePointer.matches ||
        document.body.classList.contains('menu-open') || document.querySelector('dialog[open]')) return null;
    return document.body.classList.contains('design-open') ? document.querySelector('.design-view') : root;
  }

  function animate(now) {
    const state = motion;
    const page = state.page;
    if (activePage() !== page || Math.abs(page.scrollTop - state.written) > 1) {
      stop();
      return;
    }
    // Same decay at 60 Hz and 120 Hz. Preserve fractional progress between writes.
    const elapsed = Math.max(0, now - state.time);
    state.time = now;
    const fraction = 1 - Math.pow(1 - lerp, elapsed * 60 / 1000);
    state.position += (state.target - state.position) * fraction;
    const done = Math.abs(state.target - state.position) < 0.5;
    page.scrollTo({ top: done ? state.target : state.position, behavior: 'instant' });
    state.written = page.scrollTop;
    if (done) motion = null;
    else state.frame = requestAnimationFrame(animate);
  }

  function wheel(event) {
    if (!event.cancelable || event.defaultPrevented || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.altKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
      stop();
      return;
    }
    const page = activePage();
    if (!page || !page.contains(event.target) ||
        event.target.closest('textarea, input, select, [contenteditable], [data-native-scroll]')) {
      stop();
      return;
    }
    for (let node = event.target; node && node !== page; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight && /^(auto|scroll)$/.test(getComputedStyle(node).overflowY)) {
        stop();
        return;
      }
    }
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? page.clientHeight : 1;
    const delta = event.deltaY * unit;
    const current = page.scrollTop;
    if (motion && (motion.page !== page || Math.abs(current - motion.written) > 1)) stop();
    const previous = motion?.target ?? current;
    // Discard residual momentum as soon as the user reverses direction.
    const start = (previous - current) * delta < 0 ? current : previous;
    const target = Math.max(0, Math.min(page.scrollHeight - page.clientHeight, start + delta));
    if (target === current) {
      stop();
      return;
    }
    event.preventDefault();
    if (motion) {
      motion.target = target;
      return;
    }
    motion = { page, position: current, written: current, target, time: performance.now(),
      frame: requestAnimationFrame(animate) };
  }

  window.addEventListener('wheel', wheel, { passive: false });
  for (const type of ['pointerdown', 'touchstart', 'keydown', 'hashchange', 'popstate', 'pagehide', 'resize']) {
    window.addEventListener(type, stop, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', stop);
  reduced.addEventListener('change', stop);
  finePointer.addEventListener('change', stop);
})();
