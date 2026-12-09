import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { RHINO_MODEL, HERO_LAYER_COUNT, HERO_LINE_COUNT, HERO_OBJECT_COUNT, HERO_ROTATION_SECONDS, createLayerProfiles, rotationAt, followPointer, layerFrame, projectPoint, projectedSegments, canvasLayout } from '../site/hero-spin-model.js';
import { initHeroSpin } from '../site/hero-spin.js';

function emitter(extra = {}) {
  const listeners = new Map();
  return Object.assign({
    addEventListener(type, fn) { const set = listeners.get(type) ?? new Set(); set.add(fn); listeners.set(type, set); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    emit(type, detail = {}) { for (const fn of listeners.get(type) ?? []) fn(detail); }
  }, extra);
}
function harness({ reduced = false, failDraw = false, noContext = false, width = 1440, height = 585 } = {}) {
  const frames = new Map(), classes = new Set(), coordinates = [];
  let nextId = 0, now = 0, intersect, mutation, reads = 0, draws = 0;
  const record = (x,y) => { assert.ok(Number.isFinite(x) && Number.isFinite(y)); coordinates.push([x,y]); if (coordinates.length > 40) coordinates.shift(); };
  const ctx = {
    globalAlpha: 1, clearRect() {},
    setTransform(...args) { assert.ok(args.every(Number.isFinite)); },
    beginPath() { if (failDraw) throw Error('Canvas unavailable'); },
    moveTo: record, lineTo: record, stroke() { draws++; }
  };
  const canvas = { hidden: true, width: 0, height: 0, getContext: () => noContext ? null : ctx };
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
  const controller = initHeroSpin(root, { win, doc });
  return { root, canvas, toggle, frames, coordinates, controller, doc, policy, win,
    get reads() { return reads; }, get draws() { return draws; },
    enter(value = true) { intersect?.([{ isIntersecting: value }]); },
    reduce(value) { policy.matches = value; policy.emit('change'); },
    fail() { failDraw = true; },
    overlay(value) { value ? classes.add('menu-open') : classes.delete('menu-open'); mutation(); },
    pointer(x = width, y = 100 + height / 2, pointerType = 'mouse') { root.emit('pointermove', { clientX: x, clientY: y, pointerType, target: { closest: () => false } }); },
    advance(count, fps = 60) { for (let i = 0; i < count; i++) { now += 1000 / fps; const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn(now)); } }
  };
}

test('the Rhino source supplies one structure with 12 original floors and 72 original line segments', () => {
  const profiles = createLayerProfiles();
  assert.equal(RHINO_MODEL.gitBlob, '72dbeb3ff052373f606a1a690101f1dab9353089');
  assert.equal(HERO_OBJECT_COUNT, 1);
  assert.equal(HERO_LAYER_COUNT, 12);
  assert.equal(HERO_LINE_COUNT, 72);
  assert.equal(profiles.reduce((sum,p)=>sum+p.segments.length,0),72);
  assert.equal(new Set(profiles.map(p=>p.sourceLayerIndex)).size,12);
  for (const p of profiles) {
    assert.equal(p.segments.length,6);
    assert.equal(rotationAt(p,0),0, 'the first frame retains the original layer alignment');
    const frame=layerFrame(p,0);
    for(let i=0;i<6;i++) for(let endpoint=0;endpoint<2;endpoint++) {
      const source=p.segments[i][endpoint], actual=frame.segments[i][endpoint];
      assert.deepEqual(actual,[source[0]-RHINO_MODEL.center[0],source[1]-RHINO_MODEL.center[1],p.height]);
    }
  }
  for(let i=1;i<profiles.length;i++) assert.ok(Math.abs(profiles[i].height-profiles[i-1].height-258.955045984649)<1e-6);
});

test('12 floors rotate about their own vertical centers without changing line lengths or floor spacing', () => {
  const profiles=createLayerProfiles();
  assert.equal(HERO_ROTATION_SECONDS,3);
  const maxPhaseSpread=Math.max(...profiles.map(p=>p.delay))*Math.PI*2/HERO_ROTATION_SECONDS+.32;
  assert.equal(new Set(profiles.map(p=>p.delay)).size,12);
  for(const seconds of [0,.3,1,5,30,120,86400]) {
    const angles=profiles.map(p=>rotationAt(p,seconds));
    assert.ok(Math.max(...angles)-Math.min(...angles)<maxPhaseSpread, 'the phase spread stays bounded over a full day');
    for(const p of profiles) {
      if(seconds>1) assert.ok(Math.abs(rotationAt(p,seconds+HERO_ROTATION_SECONDS)-rotationAt(p,seconds)-Math.PI*2)<1e-9);
      const frame=layerFrame(p,seconds,{x:1,y:-1});
      for(let i=0;i<6;i++) {
        const [a,b]=frame.segments[i], [sourceA,sourceB]=p.segments[i];
        assert.ok(Math.abs(Math.hypot(...a.map((v,k)=>v-b[k]))-Math.hypot(...sourceA.map((v,k)=>v-sourceB[k])))<1e-9);
        assert.equal(a[2],p.height);assert.equal(b[2],p.height);
      }
    }
  }
});

test('mouse travel produces opposite 180-degree horizontal turns and a full downward flip', () => {
  const profile=createLayerProfiles().at(-1);
  for(const direction of [-1,1]) for(const fraction of [.5,1]) {
    const frame=layerFrame(profile,0,{x:direction*fraction,y:0});
    const angle=direction*fraction*Math.PI;
    const [rawX,rawY]=profile.segments[0][0];
    const x=rawX-RHINO_MODEL.center[0], y=rawY-RHINO_MODEL.center[1];
    const [actualX,actualY]=frame.segments[0][0];
    assert.ok(Math.abs(actualX-(x*Math.cos(angle)-y*Math.sin(angle)))<1e-9);
    assert.ok(Math.abs(actualY-(x*Math.sin(angle)+y*Math.cos(angle)))<1e-9);
    assert.equal(frame.tilt,0);
    if(fraction===1) assert.deepEqual(layerFrame(profile,0,{x:direction*10,y:0}),frame);
  }
  for(const [pointerY,expectedTilt] of [[-10,0],[-1,0],[0,0],[.5,Math.PI/2],[1,Math.PI],[10,Math.PI]]) {
    assert.ok(Math.abs(layerFrame(profile,0,{x:0,y:pointerY}).tilt-expectedTilt)<1e-12);
  }
  const centerTop=[0,0,profile.height];
  const upright=projectPoint(centerTop,layerFrame(profile,0,{x:0,y:0}).tilt);
  const inverted=projectPoint(centerTop,layerFrame(profile,0,{x:0,y:1}).tilt);
  assert.ok(upright.y<0&&inverted.y>0,'the upper model center must move below the pivot at full flip');
  assert.ok(Math.abs(upright.depth+inverted.depth)<1e-9,'full flipping reverses camera depth as well as screen height');
});

test('the original Perspective camera is orthonormal and preserves the reference projection', () => {
  const {right,up,towardViewer}=RHINO_MODEL.camera;
  for(const v of [right,up,towardViewer]) assert.ok(Math.abs(Math.hypot(...v)-1)<1e-12);
  for(const [a,b] of [[right,up],[right,towardViewer],[up,towardViewer]]) assert.ok(Math.abs(a.reduce((sum,v,i)=>sum+v*b[i],0))<1e-12);
  const p=projectPoint([-728,-516.999765,-1424.25275291557]);
  assert.ok(Math.abs(p.x-(-830.5856838608983))<1e-8);
  assert.ok(Math.abs(p.y-1416.595465590101)<1e-8);
  assert.ok(Math.abs(p.depth-(-213.9543700462355))<1e-8);
  assert.ok(p.x<0&&p.y>0, 'the lower-left source corner stays below and left of the center');
});

test('height-led framing fills the hero while width changes preserve zoom and allow cropping', () => {
  const profiles=createLayerProfiles();
  for(const [width,height] of [[320,505],[390,650],[1440,720],[2560,1100]]) {
    const layout=canvasLayout(width,height,3);
    assert.ok(layout.pixelWidth*layout.pixelHeight<=3000000);
    assert.ok(layout.ratio<=1.5);
    assert.equal(layout.scale,canvasLayout(width*2,height,3).scale,'narrow screens must not shrink the model');
    for(let step=0;step<=32;step++) for(const x of [-1,-.5,0,.5,1]) for(const y of [-1,0,.25,.5,.75,1]) {
      const lines=projectedSegments(profiles.map(p=>layerFrame(p,step*HERO_ROTATION_SECONDS/32,{x,y})),layout);
      assert.equal(lines.length,72);
      const points=lines.flatMap(line=>[line.a,line.b]);
      for(const p of points) assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));
      if(x===0&&y===0) {
        const ys=points.map(p=>p.y), min=Math.min(...ys), max=Math.max(...ys);
        assert.ok(max-min>=height,'the idle-pointer model fills the vertical frame throughout a turn');
        assert.ok(max-min<height*1.3,'cropping stays modest throughout an automatic turn');
        assert.ok(min<0||max>height,'oversize artwork is intentionally cropped by the viewport');
      }
    }
  }
});

test('pointer follow is frame-rate independent and the lower layers trail the upper layers', () => {
  const follow=fps=>{let value=0;for(let i=0;i<fps;i++)value=followPointer(value,1,1/fps,.35);return value;};
  assert.ok(Math.abs(follow(30)-follow(120))<1e-12);
  const profiles=createLayerProfiles();
  assert.ok(followPointer(0,1,.1,profiles.at(-1).lag)>followPointer(0,1,.1,profiles[0].lag));
});

test('visible animation paints 72 lines in a single 30fps loop without image requests or layout reads per frame', () => {
  const h=harness();assert.equal(h.draws,0);h.enter();
  assert.equal(h.controller.layerCount,12);
  assert.equal(h.root.dataset.heroObjectCount,'1');assert.equal(h.root.dataset.heroLineCount,'72');
  assert.equal(h.controller.state,'running');
  const reads=h.reads,draws=h.draws;h.advance(120);
  assert.equal(h.frames.size,1);assert.equal(h.reads,reads);
  assert.ok(h.draws-draws>=58*72&&h.draws-draws<=61*72);
  assert.ok(h.controller.elapsed>1.9&&h.controller.elapsed<2.01);
  h.controller.destroy();assert.equal(h.frames.size,0);assert.equal(h.canvas.hidden,true);
});

test('mouse movement changes the projection while touch preserves native scrolling and the idle projection', () => {
  const mouse=harness(),touch=harness(),idle=harness();
  for(const h of [mouse,touch,idle])h.enter();
  mouse.pointer(1440,685);touch.pointer(1440,685,'touch');
  for(const h of [mouse,touch,idle])h.advance(60);
  assert.notDeepEqual(mouse.coordinates,idle.coordinates);assert.deepEqual(touch.coordinates,idle.coordinates);
  for(const h of [mouse,touch,idle])h.controller.destroy();
});

test('pause, hidden tabs, menus, routes and offscreen hero freeze time and resume without a jump', () => {
  const h=harness();h.enter();h.advance(60);
  const freeze=action=>{const elapsed=h.controller.elapsed;action();h.advance(600);assert.equal(h.frames.size,0);assert.equal(h.controller.elapsed,elapsed);};
  freeze(()=>h.toggle.emit('click'));assert.equal(h.toggle.attrs['aria-pressed'],'true');
  h.toggle.emit('click');h.advance(2);
  freeze(()=>{h.doc.hidden=true;h.doc.emit('visibilitychange');});
  h.doc.hidden=false;h.doc.emit('visibilitychange');h.advance(2);
  freeze(()=>h.overlay(true));h.overlay(false);h.advance(2);
  h.enter(false);freeze(()=>{});
  const elapsed=h.controller.elapsed;h.enter();h.advance(1);assert.equal(h.controller.elapsed,elapsed);
  freeze(()=>h.win.emit('pagehide'));h.win.emit('pageshow');assert.equal(h.frames.size,1);
  h.controller.destroy();
});

test('reduced motion and an unavailable canvas retain the Rhino model fallback', async () => {
  const reduced=harness({reduced:true});reduced.enter();
  assert.equal(reduced.draws,0);assert.equal(reduced.frames.size,0);assert.equal(reduced.controller.state,'reduced');
  reduced.reduce(false);assert.equal(reduced.controller.state,'running');
  reduced.advance(60);reduced.reduce(true);assert.equal(reduced.frames.size,0);assert.equal(reduced.canvas.hidden,true);
  const missing=harness({noContext:true});assert.equal(missing.controller,null);assert.equal(missing.canvas.hidden,true);
  const svg=await readFile(new URL('../site/assets/hero-rhino-fallback.svg',import.meta.url),'utf8');
  assert.equal((svg.match(/<path /g)||[]).length,72);
  const html=await readFile(new URL('../site/index.html',import.meta.url),'utf8');
  assert.ok(html.includes('assets/hero-rhino-fallback.svg'));assert.ok(!html.includes('assets/hero-line-01.svg'));
  reduced.controller.destroy();
});

test('a drawing failure cancels the loop and restores the static Rhino artwork', () => {
  const h=harness();h.enter();h.advance(10);h.fail();h.advance(10);
  assert.equal(h.frames.size,0);assert.equal(h.controller.state,'static');assert.equal(h.root.dataset.heroMode,'static');
  assert.equal(h.canvas.hidden,true);assert.equal(h.toggle.hidden,true);h.controller.destroy();
});
