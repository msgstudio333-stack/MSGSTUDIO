import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../site/menu.js', import.meta.url), 'utf8');
function fixture({ reduced = false, withGroups = false, finePointer = true, withDisclosure = false } = {}) {
  function node() {
    const events = new Map(), attributes = new Map(), classes = new Set(), properties = new Map();
    return {
      dataset: {},
      addEventListener(type, fn) { if (!events.has(type)) events.set(type, []); events.get(type).push(fn); },
      async emit(type, event = {}) { await Promise.all((events.get(type) ?? []).map(fn => fn(event))); },
      setAttribute(key, value) { attributes.set(key, value); },
      hasAttribute(key) { return attributes.has(key); },
      removeAttribute(key) { attributes.delete(key); },
      getAttribute(key) { return attributes.get(key); },
      focus() { document.activeElement = this; },
      contains(other) { return other === this || (this.descendants ?? []).includes(other); },
      classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name), toggle(name,on) { if(on)classes.add(name);else classes.delete(name); } },
      style: { setProperty: (key, value) => properties.set(key, value), removeProperty: key => properties.delete(key), getPropertyValue: key => properties.get(key) },
      getBoundingClientRect() { return { left: 100, top: 100, width: 200, height: 100 }; }
    };
  }
  const menu = node(), home = node(), design = node(), closeButton = node(), magnet = node(), link = node(), target = node();
  const document = { ...node(), body: node(), activeElement: home,
    querySelector: () => menu, querySelectorAll: () => [home, design], getElementById: () => target };
  const window = node(), reducedMedia = { ...node(), matches: reduced }, fine = { ...node(), matches: finePointer };
  const groups = withGroups ? [0, 1].map(() => {
    const group = node(), toggle = node(), panel = node(), child = node(), heading = withDisclosure ? node() : null;
    toggle.click = () => toggle.emit('click');
    group.descendants = [toggle, panel, child]; panel.descendants = [child];
    group.querySelector = selector => selector === '[data-menu-disclosure]' ? heading : selector === '.menu-submenu-toggle' ? toggle : panel;
    return {node:group,toggle,panel,child,heading};
  }) : [];
  const frames = new Map(), timers = new Map(); let serial = 0, navigations = 0;
  menu.open = false;
  menu.showModal = () => { menu.open = true; };
  menu.close = () => { menu.open = false; queueMicrotask(() => menu.emit('close')); };
  menu.querySelector = () => closeButton;
  menu.querySelectorAll = selector => selector === '.menu-magnet' ? [magnet] : selector === '[data-menu-group]' ? groups.map(group=>group.node) : [link];
  link.href = 'https://msg.test/#content';
  link.querySelector = () => magnet;
  link.target = '';
  link.click = () => { navigations++; };
  target.closest = () => null;
  vm.runInNewContext(source, {
    document, window, URL, location: new URL('https://msg.test/#home'),
    matchMedia: query => query.includes('reduced-motion') ? reducedMedia : fine,
    requestAnimationFrame: fn => { frames.set(++serial, fn); return serial; },
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: fn => { timers.set(++serial, fn); return serial; },
    clearTimeout: id => timers.delete(id), WeakMap, Object, Promise
  });
  return {
    menu, home, design, closeButton, link, target, magnet, document, reducedMedia, groups, frames, timers, api: window.MSGMenu,
    get navigations() { return navigations; },
    frame() { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn => fn()); },
    finish() { const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(fn => fn()); },
    event(overrides = {}) { return { button: 0, target: { closest: () => link }, preventDefault() { this.defaultPrevented = true; }, ...overrides }; }
  };
}

test('Home and Design share a modal, Escape animates before restoring the correct opener', async () => {
  const f = fixture();
  await f.design.emit('click'); f.frame();
  assert.ok(f.menu.open);
  assert.equal(f.document.activeElement, f.closeButton);
  assert.ok(f.document.body.classList.contains('menu-open'));
  assert.equal(f.home.getAttribute('aria-expanded'), 'true');
  assert.equal(f.design.getAttribute('aria-expanded'), 'true');
  let prevented = false;
  await f.menu.emit('cancel', { preventDefault() { prevented = true; } });
  assert.ok(prevented);
  assert.ok(f.menu.open, 'native dialog remains modal during the exit');
  f.finish(); await Promise.resolve();
  assert.equal(f.menu.open, false);
  assert.equal(f.document.activeElement, f.design);
  assert.equal(f.document.body.classList.contains('menu-open'), false);
  assert.equal(f.home.getAttribute('aria-expanded'), 'false');
  assert.equal(f.frames.size, 0);
});

test('links navigate after closing, modified clicks stay native, and reopening cancels pending navigation', async () => {
  const f = fixture();
  f.api.open(f.home); f.frame();
  const modified = f.event({ metaKey: true });
  await f.menu.emit('click', modified);
  assert.equal(modified.defaultPrevented, undefined);
  assert.equal(f.menu.open, true);
  const pending = f.menu.emit('click', f.event());
  assert.equal(f.navigations, 0);
  assert.equal(f.menu.open, true);
  f.finish(); await pending;
  assert.equal(f.navigations, 1);
  assert.equal(f.menu.open, false);
  assert.equal(f.document.activeElement, f.target);
  f.api.open(f.design); f.frame();
  const cancelled = f.menu.emit('click', f.event());
  f.api.open(f.design); f.frame();
  await cancelled;
  assert.equal(f.navigations, 1, 'cancelled exits must not navigate later');
  assert.equal(f.timers.size, 0);
  assert.equal(f.menu.open, true);
});

test('reduced motion closes immediately; magnetic pointer work coalesces and stops on exit', async () => {
  const f = fixture();
  f.api.open(f.home); f.frame();
  await f.link.emit('pointerenter');
  for (let i = 0; i < 10; i++) await f.link.emit('pointermove', { pointerType: 'mouse', clientX: 500, clientY: 500 });
  assert.equal(f.frames.size, 1);
  f.frame();
  assert.equal(f.magnet.style.getPropertyValue('--menu-x'), '-18px', 'magnetic movement stays bounded');
  assert.equal(f.frames.size, 0, 'no continuous animation loop');
  await f.link.emit('pointerleave');
  assert.equal(f.magnet.style.getPropertyValue('--menu-x'), undefined);
  const pending = f.api.close();
  f.reducedMedia.matches = true;
  await f.reducedMedia.emit('change');
  await pending;
  assert.equal(f.menu.open, false);
  assert.equal(f.timers.size, 0);
  f.api.open(f.home);
  assert.ok(f.menu.classList.contains('is-open'));
  await f.api.close();
  assert.equal(f.menu.open, false);
  assert.equal(f.frames.size, 0);
});

test('hover opens one submenu, protects keyboard focus, and Escape closes the submenu before the dialog', async () => {
  const f=fixture({withGroups:true});f.api.open(f.home);f.frame();
  const [first,second]=f.groups;
  assert.equal(first.panel.inert,true);
  await first.node.emit('pointerenter',{pointerType:'mouse'});
  assert.equal(first.toggle.getAttribute('aria-expanded'),'true');assert.equal(first.panel.inert,false);
  await second.node.emit('pointerenter',{pointerType:'mouse'});
  assert.equal(first.panel.inert,true);assert.equal(second.panel.inert,false);
  await second.node.emit('pointerleave');assert.equal(second.panel.inert,true);
  first.child.focus();await first.node.emit('focusin',{target:first.child});
  await second.node.emit('pointerenter',{pointerType:'mouse'});
  assert.equal(first.panel.inert,false,'hover must not hide the focused submenu');
  let prevented=false,stopped=false;
  await f.menu.emit('keydown',{key:'Escape',preventDefault(){prevented=true;},stopPropagation(){stopped=true;}});
  assert.ok(prevented&&stopped);assert.equal(f.menu.open,true);assert.equal(first.panel.inert,true);assert.equal(f.document.activeElement,first.toggle);
  await f.menu.emit('cancel',{preventDefault(){}});f.finish();await Promise.resolve();assert.equal(f.menu.open,false);
});

test('touch uses the disclosure button; closing and reopening resets every submenu', async () => {
  const f=fixture({withGroups:true,finePointer:false});f.api.open(f.home);f.frame();
  const [group]=f.groups;
  await group.node.emit('pointerenter',{pointerType:'touch'});assert.equal(group.panel.inert,true);
  group.toggle.focus();await group.toggle.emit('click');assert.equal(group.panel.inert,false);
  await group.toggle.emit('click');assert.equal(group.panel.inert,true);
  await group.toggle.emit('click');const closing=f.api.close();f.finish();await closing;
  f.api.open(f.home);f.frame();assert.equal(group.panel.inert,true);assert.equal(group.toggle.getAttribute('aria-expanded'),'false');
});


test('Business heading toggles its submenu on touch and keyboard without navigating', async () => {
  const f=fixture({withGroups:true,finePointer:false,withDisclosure:true});f.api.open(f.home);f.frame();
  const g=f.groups[0];g.heading.focus();await g.node.emit('focusin',{target:g.heading});
  assert.equal(g.panel.inert,true);
  await g.heading.emit('click');assert.equal(g.panel.inert,false);assert.equal(g.heading.getAttribute('aria-expanded'),'true');
  await g.heading.emit('click');assert.equal(g.panel.inert,true);assert.equal(f.menu.open,true);assert.equal(f.navigations,0);
});


test('new-tab Hiring links keep native navigation without interception or a duplicate click', async () => {
  const f=fixture();f.api.open(f.home);f.frame();f.link.target='_blank';
  const event=f.event();await f.menu.emit('click',event);
  assert.equal(event.defaultPrevented,undefined);assert.equal(f.navigations,0);assert.equal(f.menu.open,true);
});
