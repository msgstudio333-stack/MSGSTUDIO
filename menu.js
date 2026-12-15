/* Shared menu motion for Home, About and the Design gallery. */
(async () => {
  'use strict';
  const menu = document.querySelector('#site-menu');
  if (!menu) return;
  if (location.origin === 'https://msgstudio333-stack.github.io') {
    try { await (await import('./public-site.js')).initNavigation(menu); }
    catch { /* Leave the static menu usable when the CMS is unavailable. */ }
  }
  const triggers = [...document.querySelectorAll('[aria-controls="site-menu"]')];
  const closeButton = menu.querySelector('.menu-close');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  let state = 'closed', opener = null, frame = 0, timer = 0, finishClose = null;
  let closing = null, resolveClosing = null, pointerFrame = 0, pointer = null;
  const bounds = new WeakMap();
  const groups = [...menu.querySelectorAll('[data-menu-group]')].map(node => ({ node, toggle: node.querySelector('.menu-submenu-toggle'), panel: node.querySelector('.menu-submenu-shell') }));
  let activeGroup = null;
  function revealGroup(group) {
    activeGroup = group;
    for (const entry of groups) {
      const on = entry === group;
      // Move focus out before hiding a submenu from assistive technology.
      if (!on && entry.panel.contains(document.activeElement)) entry.toggle.focus({ preventScroll: true });
      entry.node.classList.toggle('is-expanded', on);
      entry.toggle.setAttribute('aria-expanded', String(on));
      entry.node.querySelector('[data-menu-disclosure]')?.setAttribute('aria-expanded', String(on));
      entry.panel.inert = !on;
      entry.panel.setAttribute('aria-hidden', String(!on));
    }
  }

  function expanded(value) {
    triggers.forEach(button => button.setAttribute('aria-expanded', String(value)));
  }
  function resetPointer() {
    if (pointerFrame) cancelAnimationFrame(pointerFrame);
    pointerFrame = 0;
    pointer = null;
    menu.querySelectorAll('.menu-magnet').forEach(node => {
      node.style.removeProperty('--menu-x');
      node.style.removeProperty('--menu-y');
    });
  }
  function settle(result) {
    clearTimeout(timer);
    finishClose = null;
    resolveClosing?.(result);
    resolveClosing = null;
    closing = null;
  }
  function cleanUp() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    resetPointer();
    revealGroup(null);
    menu.classList.remove('is-open');
    menu.dataset.menuState = state = 'closed';
    document.body.classList.remove('menu-open');
    expanded(false);
  }
  function open(button) {
    if (state === 'open') return;
    settle(false); // A reopen cancels any pending link navigation.
    opener = button ?? document.activeElement;
    revealGroup(null);
    if (!menu.open) menu.showModal();
    menu.scrollTop = 0;
    menu.dataset.menuState = state = 'open';
    document.body.classList.add('menu-open');
    expanded(true);
    closeButton.focus({ preventScroll: true });
    if (frame) cancelAnimationFrame(frame);
    // Commit the masked initial state before transitioning the labels into view.
    menu.getBoundingClientRect();
    if (reduced.matches) menu.classList.add('is-open');
    else frame = requestAnimationFrame(() => {
      frame = 0;
      if (state === 'open') menu.classList.add('is-open');
    });
  }
  function close({ restoreFocus = true } = {}) {
    if (!menu.open) return Promise.resolve(true);
    if (closing) return closing;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    resetPointer();
    revealGroup(null);
    menu.dataset.menuState = state = 'closing';
    menu.classList.remove('is-open');
    expanded(false);
    closing = new Promise(resolve => { resolveClosing = resolve; });
    const result = closing;
    finishClose = () => {
      const target = restoreFocus ? opener : null;
      menu.close();
      cleanUp();
      target?.focus({ preventScroll: true });
      settle(true);
    };
    if (reduced.matches) finishClose();
    else timer = setTimeout(() => finishClose?.(), 500);
    return result;
  }
  triggers.forEach(button => button.addEventListener('click', () => open(button)));
  closeButton.addEventListener('click', () => close());
  menu.addEventListener('cancel', event => { event.preventDefault(); close(); });
  menu.addEventListener('close', () => {
    // Also recover if another component closes the native dialog directly.
    if (state === 'closing') return;
    cleanUp();
    settle(true);
  });
  menu.addEventListener('click', async event => {
    const link = event.target.closest('a[href]');
    if (!menu.open || !link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target === '_blank' || link.hasAttribute('download')) return;
    event.preventDefault();
    if (state === 'closing') return;
    if (!await close({ restoreFocus: false })) return;
    // Reuse the existing Design router and native navigation after the exit.
    link.click();
    const url = new URL(link.href, location.href);
    const target = url.origin === location.origin && url.pathname === location.pathname && url.hash ? document.getElementById(url.hash.slice(1)) : null;
    if (!target || target.closest('[hidden], [inert]')) return;
    const hadTabIndex = target.hasAttribute('tabindex');
    if (!hadTabIndex) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    if (!hadTabIndex) target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true });
  });
  for (const entry of groups) {
    entry.node.addEventListener('pointerenter', event => {
      if (state !== 'open' || !fine.matches || event.pointerType !== 'mouse') return;
      if (groups.some(group => group.panel.contains(document.activeElement))) return;
      revealGroup(entry);
    });
    entry.node.addEventListener('pointerleave', () => {
      if (activeGroup === entry && !entry.node.contains(document.activeElement)) revealGroup(null);
    });
    entry.node.addEventListener('focusin', event => {
      if (state === 'open' && event.target !== entry.toggle && event.target !== entry.node.querySelector('[data-menu-disclosure]')) revealGroup(entry);
    });
    entry.node.addEventListener('focusout', event => {
      if (!entry.node.contains(event.relatedTarget) && activeGroup === entry) revealGroup(null);
    });
    entry.node.querySelector('[data-menu-disclosure]')?.addEventListener('click', () => entry.toggle.click());
    entry.toggle.addEventListener('click', () => {
      if (state === 'open') revealGroup(activeGroup === entry ? null : entry);
    });
  }
  menu.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || state !== 'open' || !activeGroup) return;
    event.preventDefault(); event.stopPropagation();
    const previous = activeGroup;
    revealGroup(null);
    previous.toggle.focus({ preventScroll: true });
  });
  menu.querySelectorAll('.menu-nav .menu-link').forEach(link => {
    link.addEventListener('pointerenter', () => bounds.set(link, link.getBoundingClientRect()));
    link.addEventListener('pointermove', event => {
      if (state !== 'open' || !fine.matches || reduced.matches || event.pointerType !== 'mouse') return;
      const rect = bounds.get(link);
      if (!rect) return;
      const limit = value => Math.max(-18, Math.min(18, value));
      pointer = { node: link.querySelector('.menu-magnet'), x: limit((event.clientX - rect.left - rect.width / 2) * -.2), y: limit((event.clientY - rect.top - rect.height / 2) * -.2) };
      if (!pointerFrame) pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0;
        if (!pointer) return;
        pointer.node.style.setProperty('--menu-x', `${pointer.x}px`);
        pointer.node.style.setProperty('--menu-y', `${pointer.y}px`);
      });
    });
    link.addEventListener('pointerleave', resetPointer);
  });
  menu.addEventListener('scroll', resetPointer, { passive: true });
  window.addEventListener('resize', resetPointer, { passive: true });
  menu.addEventListener('keydown', resetPointer);
  fine.addEventListener('change', resetPointer);
  reduced.addEventListener('change', () => {
    resetPointer();
    if (!reduced.matches) return;
    if (state === 'closing') finishClose?.();
    else if (state === 'open') menu.classList.add('is-open');
  });
  window.MSGMenu = Object.freeze({ open, close });
})();
