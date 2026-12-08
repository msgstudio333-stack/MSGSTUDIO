import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../.generated/public/ribbons.js', import.meta.url), 'utf8');
const matterSource = await readFile(new URL('../.generated/public/assets/matter-0.20.0.min.js', import.meta.url), 'utf8');

function harness({ reduced = false, failLoad = false, seed = 1 } = {}) {
  const events = {}, frames = new Map(), observers = [];
  let id = 0, now = 0, intersect, collisions = 0, engine;
  const births = [], releases = [], profiles = new Map(), visiblePairs = new Set(), loadedScripts = [];
  let visibleCollisions = 0, passedForeground = false;
  let randomState = seed, peakAngular = 0, peakRotation = 0;
  const initialAngles = new Map();
  const seededMath = Object.assign(Object.create(Math), { random() {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 4294967296;
  } });
  function element() { return { attrs: {}, children: [], hidden: true,
    setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; },
    append(node) { this.children.push(node); node.remove = () => this.children.splice(this.children.indexOf(node), 1); births.push(engine.timing.timestamp); releases.push({ ...node.attrs }); }, replaceChildren() { this.children = []; } }; }
  const svg = element(), toggle = element(); svg.attrs.hidden = '';
  toggle.addEventListener = (event, fn) => events.toggle = fn;
  const stage = { clientWidth: 1920, clientHeight: 1648, dataset: {}, querySelector: s => s === '.ribbons-physics' ? svg : toggle };
  const policy = { matches: reduced, addEventListener: (event, fn) => events.motion = fn };
  const document = { hidden: false, body: { classList: { contains: () => false } },
    querySelector: s => s === '[data-ribbons-stage]' ? stage : s === '[data-ribbons-scene]' ? {} : null,
    querySelectorAll: () => [], createElementNS: element, createElement: element,
    head: { append: s => { loadedScripts.push(s.src); queueMicrotask(() => failLoad ? s.onerror() : s.onload()); } },
    addEventListener: (event, fn) => events[event] = fn };
  const context = vm.createContext({ console, document, Math: seededMath, matchMedia: () => policy,
    requestAnimationFrame: fn => { frames.set(++id, fn); return id; },
    cancelAnimationFrame: n => frames.delete(n),
    IntersectionObserver: class { constructor(fn) { intersect = fn; } observe() {} },
    ResizeObserver: class { observe() {} },
    MutationObserver: class { constructor(fn) { observers.push(fn); } observe() {} }
  });
  context.window = context;
  context.addEventListener = (event, fn) => events[event] = fn;
  vm.runInContext(matterSource, context);
  const create = context.Matter.Engine.create;
  context.Matter.Engine.create = options => {
    engine = create(options);
    context.Matter.Events.on(engine, 'collisionStart', e => {
      collisions += e.pairs.filter(p => !p.bodyA.isStatic && !p.bodyB.isStatic).length;
      for (const pair of e.pairs) {
        if (pair.bodyA.isStatic || pair.bodyB.isStatic) continue;
        if (pair.collision.supports.some(point => point && point.y > 0 && point.y < 1648)) {
          visibleCollisions++;
          visiblePairs.add([pair.bodyA.plugin.ribbon.kind, pair.bodyB.plugin.ribbon.kind].sort().join('/'));
        }
      }
    }); return engine;
  };
  vm.runInContext(source, context);
  async function flush() { for (let i = 0; i < 5; i++) await Promise.resolve(); }
  return { svg, toggle, stage, frames, document, policy, events, births, releases, profiles, visiblePairs, loadedScripts,
    physics: context.Matter, createReferenceEngine: create,
    get engine() { return engine; }, get collisions() { return collisions; },
    get visibleCollisions() { return visibleCollisions; }, get passedForeground() { return passedForeground; },
    get peakAngular() { return peakAngular; }, get peakRotation() { return peakRotation; },
    async enter(value = true) { intersect([{ isIntersecting: value }]); await flush(); },
    async changeMotion(value) { policy.matches = value; events.motion(); await flush(); },
    async visibility(value) { document.hidden = value; events.visibilitychange(); await flush(); },
    advance(count) { for (let i = 0; i < count; i++) {
      now += 1000 / 60; const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn => fn(now));
      engine?.world.bodies.filter(body => !body.isStatic).forEach(body => {
        if (!initialAngles.has(body.id)) initialAngles.set(body.id, body.angle);
        if (!profiles.has(body.id)) profiles.set(body.id, {
          kind: body.plugin.ribbon.kind, pattern: body.plugin.ribbon.pattern,
          drag: body.frictionAir, fallSpeed: body.plugin.ribbon.fallSpeed,
          mass: body.mass, inertia: body.inertia, x: body.position.x, angle: body.angle
        });
        if (body.position.y > 1648) passedForeground = true;
        peakAngular = Math.max(peakAngular, Math.abs(body.angularVelocity));
        peakRotation = Math.max(peakRotation, Math.abs(body.angle - initialAngles.get(body.id)));
      });
    } }
  };
}

for (const seed of [1, 19, 723]) test(`irregular falling stays gentle and bounded over two minutes (seed ${seed})`, async (t) => {
  const h = harness({ seed }); await h.enter(); h.advance(60 * 120);
  assert.ok(!('hidden' in h.svg.attrs));
  assert.ok(h.births.length >= 99, 'doubled release rate persists over two minutes');
  assert.ok(h.collisions > 0, 'falling bars retain real collisions');
  assert.ok(h.visibleCollisions >= 3, 'collisions occur in the visible falling area');
  assert.ok(h.visiblePairs.size >= 2, 'different lengths meet each other');
  const gaps = h.births.slice(1).map((time, i) => time - h.births[i]);
  for (const gap of gaps) assert.ok(gap >= 450 - 17 && gap <= 1200 + 17);
  assert.ok(new Set(gaps.map(gap => Math.round(gap / 100))).size > 6, 'release intervals vary');
  assert.ok(h.peakAngular <= .006001, 'collision spin speed is capped');
  assert.ok(h.peakAngular > .0005, 'gentle rotation is visible');
  assert.ok(h.peakRotation < Math.PI, 'bars do not spin around repeatedly');
  t.diagnostic(`Peak rotation ${(h.peakRotation * 180 / Math.PI).toFixed(1)} degrees, peak speed ${(h.peakAngular * 60 * 180 / Math.PI).toFixed(1)} degrees/sec.`);
  t.diagnostic(`${h.visibleCollisions} visible bar contacts; length pairs: ${[...h.visiblePairs].join(', ')}.`);
  t.diagnostic(`${h.births.length} bars released in two minutes; ${h.svg.children.length} remaining.`);
  assert.ok(h.svg.children.length > 0 && h.svg.children.length <= 36);
  assert.equal(h.engine.world.bodies.length, h.svg.children.length + 2);
  assert.ok(h.passedForeground, 'continues below the foreground boundary');
  assert.equal(h.stage.dataset.ribbonsState, 'running');
  assert.equal(h.frames.size, 1);
});

test('three release patterns repeat with all lengths and distinct positions/angles', async () => {
  const h = harness(); await h.enter(); h.advance(60 * 40);
  const patternIds = ['left-gather', 'right-gather', 'center-cross'];
  for (let i = 0; i < 18; i++) {
    assert.equal(h.releases[i]['data-ribbon-pattern'], patternIds[Math.floor(i / 3) % 3]);
    assert.equal(h.releases[i]['data-ribbon-length'], ['long', 'medium', 'short'][i % 3]);
  }
  for (const kind of ['long', 'medium', 'short']) {
    const entries = patternIds.map(id => [...h.profiles.values()].find(p => p.pattern === id && p.kind === kind));
    assert.ok(entries.every(Boolean));
    const xs = entries.map(p => p.x), angles = entries.map(p => p.angle);
    assert.ok(Math.max(...xs) - Math.min(...xs) > 35, 'pattern changes actual release position');
    assert.ok(Math.max(...angles) - Math.min(...angles) > .45, 'pattern changes actual release angle');
  }
});

test('all patterns use the requested 6 : 0.5 : 2 masses and consistent inertia', async () => {
  const h = harness(); await h.enter(); h.advance(60 * 40);
  const expected = { medium: 180, long: 15, short: 60 };
  const referenceInertia = {};
  for (const profile of h.profiles.values()) {
    assert.ok(Math.abs(profile.mass - expected[profile.kind]) < 1e-9);
    assert.ok(Number.isFinite(profile.inertia) && profile.inertia > 0);
    referenceInertia[profile.kind] ??= profile.inertia;
    assert.ok(Math.abs(profile.inertia - referenceInertia[profile.kind]) < 1e-5,
      'same shape/mass has consistent rotational inertia across release angles');
  }
  for (const kind of Object.keys(expected)) {
    assert.ok([...h.profiles.values()].some(p => p.kind === kind));
  }
  for (const release of h.releases) {
    const kind = release['data-ribbon-length'];
    assert.equal(Number(release['data-ribbon-weight']), expected[kind] / 30);
  }
});

test('orange speed boost preserves distinct fall speeds and pink profiles', async (t) => {
  const h = harness(); await h.enter(); h.advance(60 * 8);
  const gravity = { ...h.engine.gravity }, speeds = {};
  const { Engine, Bodies, Composite } = h.physics;
  for (const kind of ['long', 'medium', 'short']) {
    const profile = [...h.profiles.values()].find(p => p.kind === kind);
    assert.ok(profile, `released ${kind} bar`);
    const engine = h.createReferenceEngine({ gravity });
    const body = Bodies.rectangle(0, 0, 100, 80, { frictionAir: profile.drag });
    Composite.add(engine.world, body);
    for (let i = 0; i < 180; i++) {
      h.physics.Body.applyForce(body, body.position, { x: 0, y: body.mass * gravity.y * gravity.scale * (profile.fallSpeed - 1) });
      Engine.update(engine, 1000 / 60);
    }
    assert.equal(profile.fallSpeed, kind === 'medium' ? 3 : 1);
    speeds[kind] = body.velocity.y;
  }
  assert.ok(speeds.medium > speeds.short * 1.7);
  assert.ok(speeds.short > speeds.long * 1.3);
  t.diagnostic(`Free-fall speeds after 3s: ${JSON.stringify(speeds)}.`);
});

test('production orange fall reaches 3x baseline velocity without contact', async (t) => {
  const h = harness(); await h.enter();
  let orange;
  for (let i = 0; i < 200 && !orange; i++) {
    h.advance(1); orange = h.engine.world.bodies.find(body => body.plugin.ribbon?.kind === 'medium');
  }
  assert.ok(orange);
  const { Body, Bodies, Composite, Engine } = h.physics;
  for (const body of [...h.engine.world.bodies]) if (body !== orange) Composite.remove(h.engine.world, body);
  Engine.clear(h.engine); Body.setPosition(orange, { x: 1000, y: 0 });
  Body.setVelocity(orange, { x: 0, y: 0 }); Body.setAngularVelocity(orange, 0);
  const baseline = h.createReferenceEngine({ gravity: { ...h.engine.gravity } });
  const reference = Bodies.rectangle(1000, 0, 100, 80, { frictionAir: orange.frictionAir });
  Composite.add(baseline.world, reference);
  const before = h.engine.timing.timestamp;
  h.advance(24); // 400 ms, below the new 450 ms minimum release gap.
  const steps = Math.round((h.engine.timing.timestamp - before) / (1000 / 60));
  for (let i = 0; i < steps; i++) Engine.update(baseline, 1000 / 60);
  const ratio = orange.velocity.y / reference.velocity.y;
  assert.ok(Math.abs(ratio - 3) < .001, `velocity ratio ${ratio}`);
  t.diagnostic(`Orange / baseline velocity: ${ratio.toFixed(3)}x.`);
});

test('About deep routes load the root physics asset once and only when visible', async () => {
  const h = harness();
  assert.equal(h.loadedScripts.length, 0);
  await h.enter();
  for (const page of ['/about/', '/about', '/about.html']) {
    assert.equal(new URL(h.loadedScripts[0], `https://msgstudio.test${page}`).pathname, '/assets/matter-0.20.0.min.js');
  }
  await h.enter(false); await h.enter();
  assert.equal(h.loadedScripts.length, 1);
  assert.equal(h.stage.dataset.ribbonsState, 'running');
});

test('pause control freezes and resumes the existing scene', async () => {
  const h = harness(); await h.enter(); h.advance(120);
  h.events.toggle(); h.advance(300);
  assert.equal(h.frames.size, 0); assert.equal(h.stage.dataset.ribbonsState, 'paused');
  const before = h.births.length;
  h.events.toggle(); await h.visibility(false); h.advance(120);
  assert.ok(h.births.length > before); assert.equal(h.stage.dataset.ribbonsState, 'running');
});

test('offscreen and background pause without advancing physics or catching up', async () => {
  const h = harness(); await h.enter(); h.advance(30);
  const before = JSON.stringify(h.svg.children.map(e => e.attrs.transform));
  await h.enter(false); h.advance(300);
  assert.equal(h.frames.size, 0);
  assert.equal(JSON.stringify(h.svg.children.map(e => e.attrs.transform)), before);
  await h.enter(); h.advance(1);
  assert.equal(h.stage.dataset.ribbonsState, 'running');
  await h.visibility(true); h.advance(300); assert.equal(h.frames.size, 0);
  await h.visibility(false); h.advance(600);
  assert.equal(h.stage.dataset.ribbonsState, 'running');
});

test('reduced motion and load failure keep the original static SVG', async () => {
  const h = harness({ reduced: true }); await h.enter();
  assert.equal(h.engine, undefined); assert.equal(h.frames.size, 0);
  await h.changeMotion(false); h.advance(20);
  await h.changeMotion(true);
  assert.equal(h.stage.dataset.ribbonsState, 'static');
  assert.ok('hidden' in h.svg.attrs); assert.equal(h.toggle.hidden, true);
  assert.equal(h.frames.size, 0);
  await h.changeMotion(false);
  assert.ok(!('hidden' in h.svg.attrs)); assert.equal(h.toggle.hidden, false);
  h.events.toggle(); await h.changeMotion(true); await h.changeMotion(false);
  assert.equal(h.frames.size, 0, 'manual pause survives preference changes');
  assert.equal(h.toggle.hidden, false, 'pause control is restored');
  const failed = harness({ failLoad: true }); await failed.enter();
  assert.equal(failed.stage.dataset.ribbonsState, 'static');
  assert.ok('hidden' in failed.svg.attrs);
});
