import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { HERO_SLICES, HERO_OBJECT_SLICES, HERO_OBJECT_COUNT, createLayerProfiles, rotationAt, followPointer, layerFrame, canvasLayout, objectCenter } from '../site/hero-spin-model.js';
import { initHeroSpin } from '../site/hero-spin.js';

function emitter(extra = {}) {
  const listeners = new Map();
  return Object.assign({
    addEventListener(type, fn) { const set = listeners.get(type) ?? new Set(); set.add(fn); listeners.set(type, set); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    emit(type, detail = {}) { for (const fn of listeners.get(type) ?? []) fn(detail); }
  }, extra);
}
function harness({ reduced = false, failLoad = false, width = 1440, height = 500 } = {}) {
  const frames = new Map(), loaded = [], classes = new Set();
  let nextId = 0, now = 0, intersect, mutation, reads = 0, draws = 0;
  const transforms = [];
  const ctx = { globalAlpha: 1, clearRect() {}, setTransform(...args) { assert.ok(args.every(Number.isFinite)); transforms.push(args); if (transforms.length > 40) transforms.shift(); }, drawImage(image) { assert.ok(loaded.includes(image.src)); draws++; } };
  const canvas = { hidden: true, width: 0, height: 0, getContext: () => ctx };
  const stage = { querySelector: () => canvas, getBoundingClientRect() { reads++; return { left: 0, top: 100, width, height }; } };
  const toggle = emitter({ hidden: true, attrs: {}, setAttribute(key, value) { this.attrs[key] = value; } });
  const root = emitter({ dataset: {}, querySelector: selector => selector.includes('stage') ? stage : toggle });
  const policy = emitter({ matches: reduced }), fine = emitter({ matches: true });
  const doc = emitter({ hidden: false, body: { classList: { contains: name => classes.has(name) } } });
  const win = emitter({
    devicePixelRatio: 3,
    matchMedia: query => query.includes('reduced') ? policy : fine,
    requestAnimationFrame(fn) { frames.set(++nextId, fn); return nextId; },
    cancelAnimationFrame(id) { frames.delete(id); },
    ResizeObserver: class { observe() {} disconnect() {} },
    IntersectionObserver: class { constructor(fn) { intersect = fn; } observe() {} disconnect() {} },
    MutationObserver: class { constructor(fn) { mutation = fn; } observe() {} disconnect() {} }
  });
  const controller = initHeroSpin(root, { win, doc, imageLoader: async src => { if (failLoad) throw Error('load failed'); loaded.push(src); return { src }; } });
  const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  return { root, canvas, toggle, frames, loaded, transforms, controller, doc, policy, win,
    get reads() { return reads; }, get draws() { return draws; },
    async enter(value = true) { intersect([{ isIntersecting: value }]); await flush(); },
    async reduce(value) { policy.matches = value; policy.emit('change'); await flush(); },
    overlay(value) { value ? classes.add('menu-open') : classes.delete('menu-open'); mutation(); },
    pointer(x = width, y = 100 + height / 2, pointerType = 'mouse') { root.emit('pointermove', { clientX: x, clientY: y, pointerType, target: { closest: () => false } }); },
    advance(count, fps = 60) { for (let i = 0; i < count; i++) { now += 1000 / fps; const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn(now)); } }
  };
}

test('one centered object retains 30 staggered layers at twice the original size and motion speed', () => {
  const profiles = createLayerProfiles();
  assert.equal(HERO_OBJECT_COUNT, 1);
  assert.equal(profiles.length, 30);
  assert.ok(profiles.every(profile => profile.group === 0));
  assert.equal(new Set(profiles.map(p => p.phase)).size, 30);
  for (const profile of profiles) {
    for (const seconds of [0, .5, 5.25, 10.5, 120]) {
      const originalTurnAtDoubleTime = seconds * 2 * Math.PI * 2 / 21;
      const expected = profile.phase + originalTurnAtDoubleTime + .14 * Math.sin(originalTurnAtDoubleTime + profile.index * .16);
      assert.ok(Math.abs(rotationAt(profile, seconds) - expected) < 1e-12, 'the entire eased rotation plays at exactly double speed');
    }
    assert.ok(Math.abs(rotationAt(profile, 10.5) - rotationAt(profile, 0) - Math.PI * 2) < 1e-12);
    for (const seconds of [0, 19.5, 60, 120, 86400]) for (const x of [-1, 0, 1]) {
      const frame = layerFrame(profile, seconds, { x, y: -x });
      for (const vector of [frame.origin, frame.horizontal, frame.vertical]) assert.ok(Object.values(vector).every(Number.isFinite));
      const a = frame.horizontal, b = frame.vertical;
      assert.ok(Math.abs(Math.hypot(a.x, a.y, a.z) - 1) < 1e-12, 'SVG planes keep their original scale');
      assert.ok(Math.abs(a.x * b.x + a.y * b.y + a.z * b.z) < 1e-12, 'rotated SVG axes remain perpendicular');
    }
  }
  for (const seconds of [0, 120, 3600, 86400]) {
    {
      const angles = profiles.map(profile => rotationAt(profile, seconds));
      assert.ok(Math.max(...angles) - Math.min(...angles) < Math.PI / 2,
        'each staggered object stays coherent even after a full day');
    }
  }
  for (const [width, height] of [[1440, 500], [390, 415], [320, 420], [2560, 720]]) {
    const layout = canvasLayout(width, height);
    assert.deepEqual(objectCenter(layout), { x: width / 2, y: height / 2 });
    assert.equal(layout.scale, 2 * Math.min(width * .86 / 1458, height * .95 / 1860));
  }
  assert.deepEqual(HERO_OBJECT_SLICES, [[0, 1, 2, 3]], 'one object keeps all four original strokes in their original positions');
});

test('pointer follow is frame-rate independent and trailing layers respond later', () => {
  const follow = fps => { let value = 0; for (let i = 0; i < fps; i++) value = followPointer(value, 1, 1 / fps, .35); return value; };
  assert.ok(Math.abs(follow(30) - follow(120)) < 1e-12);
  const profiles = createLayerProfiles();
  const early = followPointer(0, 1, .1, profiles[0].lag), late = followPointer(0, 1, .1, profiles.at(-1).lag);
  assert.ok(early > late && early < 1 && late > 0);
});

test('high-DPI and mobile canvases stay within the pixel budget', () => {
  for (const [width, height] of [[320, 420], [390, 500], [1440, 600], [3840, 2160], [7680, 4320]]) {
    const view = canvasLayout(width, height, 3);
    assert.ok(view.pixelWidth * view.pixelHeight <= 3000000);
    assert.ok(view.ratio <= 1.5 && view.scale > 0);
  }
});

test('visible animation uses one bounded loop, shares four SVGs and avoids layout reads per frame', async () => {
  const h = harness();
  assert.equal(h.loaded.length, 0, 'offscreen hero does not load the animated assets');
  await h.enter();
  assert.equal(h.loaded.length, 4);
  assert.equal(h.controller.layerCount, 30);
  assert.equal(h.root.dataset.heroObjectCount, '1');
  assert.equal(h.controller.state, 'running');
  const reads = h.reads, draws = h.draws;
  h.advance(120);
  assert.equal(h.frames.size, 1);
  assert.equal(h.reads, reads);
  assert.ok(h.draws - draws >= 58 * 120 && h.draws - draws <= 61 * 120, 'paint caps at 30fps on a 60Hz screen');
  assert.ok(h.controller.elapsed > 1.9 && h.controller.elapsed < 2.01);
  h.controller.destroy();
  assert.equal(h.frames.size, 0);
  assert.equal(h.canvas.hidden, true);
  assert.equal(h.root.dataset.heroMode, 'static');
});

test('mouse changes the drawing while touch leaves scrolling and the drawing untouched', async () => {
  const mouse = harness(), touch = harness(), idle = harness();
  await Promise.all([mouse.enter(), touch.enter(), idle.enter()]);
  mouse.pointer(); touch.pointer(undefined, undefined, 'touch');
  for (const h of [mouse, touch, idle]) h.advance(60);
  assert.notDeepEqual(mouse.transforms, idle.transforms);
  assert.deepEqual(touch.transforms, idle.transforms);
  for (const h of [mouse, touch, idle]) h.controller.destroy();
});

test('pause, hidden tabs, menus, routes and offscreen hero freeze time and resume without a jump', async () => {
  const h = harness(); await h.enter(); h.advance(60);
  const freeze = action => { const elapsed = h.controller.elapsed; action(); h.advance(600); assert.equal(h.frames.size, 0); assert.equal(h.controller.elapsed, elapsed); };
  freeze(() => h.toggle.emit('click'));
  assert.equal(h.toggle.attrs['aria-pressed'], 'true');
  h.toggle.emit('click'); h.advance(2);
  freeze(() => { h.doc.hidden = true; h.doc.emit('visibilitychange'); });
  h.doc.hidden = false; h.doc.emit('visibilitychange'); h.advance(2);
  freeze(() => h.overlay(true));
  h.overlay(false); h.advance(2);
  await h.enter(false); freeze(() => {});
  const elapsed = h.controller.elapsed;
  await h.enter(); h.advance(1);
  assert.equal(h.controller.elapsed, elapsed, 'background wall-clock time is not added on resume');
  assert.equal(h.frames.size, 1);
  freeze(() => h.win.emit('pagehide'));
  h.win.emit('pageshow'); assert.equal(h.frames.size, 1);
  h.controller.destroy();
});

test('reduced motion and failed image loads retain the real Figma fallback', async () => {
  const reduced = harness({ reduced: true }); await reduced.enter();
  assert.equal(reduced.loaded.length, 0);
  assert.equal(reduced.frames.size, 0);
  assert.equal(reduced.controller.state, 'reduced');
  assert.equal(reduced.root.dataset.heroMode, 'static');
  await reduced.reduce(false); assert.equal(reduced.controller.state, 'running');
  reduced.advance(60); await reduced.reduce(true);
  assert.equal(reduced.frames.size, 0); assert.equal(reduced.canvas.hidden, true);
  const failed = harness({ failLoad: true }); await failed.enter();
  assert.equal(failed.frames.size, 0); assert.equal(failed.toggle.hidden, true);
  assert.equal(failed.root.dataset.heroMode, 'static');
  for (const slice of HERO_SLICES) {
    const svg = await readFile(new URL('../site' + slice.src, import.meta.url), 'utf8');
    assert.ok(svg.includes(`width="${slice.width}"`) && svg.includes(`height="${slice.height}"`));
    assert.ok(svg.includes('<path'));
  }
  reduced.controller.destroy(); failed.controller.destroy();
});
