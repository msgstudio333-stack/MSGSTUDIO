import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { RHINO_MODEL, HERO_LAYER_COUNT, HERO_LINE_COUNT, HERO_OBJECT_COUNT, HERO_ROTATION_SECONDS, createLayerProfiles, rotationAt, pointerRoll, followAngle, addSpinImpulse, advanceSpin, layerFrame, projectPoint, projectedSegments, canvasLayout } from '../site/hero-spin-model.js';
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
    overlay(value, name = 'menu-open') { value ? classes.add(name) : classes.delete(name); mutation(); },
    pointer(x = width, y = 100 + height / 2, pointerType = 'mouse') { root.emit('pointermove', { clientX: x, clientY: y, pointerType, target: { closest: () => false } }); },
    advance(count, fps = 60) { for (let i = 0; i < count; i++) { now += 1000 / fps; const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn(now)); } }
  };
}

test('the hero uses the middle eight Rhino floors and their 48 original line segments', () => {
  const profiles = createLayerProfiles();
  assert.equal(RHINO_MODEL.gitBlob, '72dbeb3ff052373f606a1a690101f1dab9353089');
  assert.equal(HERO_OBJECT_COUNT, 1);
  assert.equal(HERO_LAYER_COUNT, 8);
  assert.equal(HERO_LINE_COUNT, 48);
  assert.equal(profiles.reduce((sum,p)=>sum+p.segments.length,0),48);
  assert.deepEqual(profiles.map(p=>p.sourceLayerIndex), RHINO_MODEL.layers.slice(2, -2).map(layer=>layer.sourceLayerIndex));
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

test('eight floors rotate about their own vertical centers without changing line lengths or floor spacing', () => {
  const profiles=createLayerProfiles();
  assert.equal(HERO_ROTATION_SECONDS,3);
  const maxPhaseSpread=Math.max(...profiles.map(p=>p.delay))*Math.PI*2/HERO_ROTATION_SECONDS+.32;
  assert.equal(new Set(profiles.map(p=>p.delay)).size,HERO_LAYER_COUNT);
  for(const seconds of [0,.3,1,5,30,120,86400]) {
    const angles=profiles.map(p=>rotationAt(p,seconds));
    assert.ok(Math.max(...angles)-Math.min(...angles)<maxPhaseSpread, 'the phase spread stays bounded over a full day');
    for(const p of profiles) {
      if(seconds>1) assert.ok(Math.abs(rotationAt(p,seconds+HERO_ROTATION_SECONDS)-rotationAt(p,seconds)-Math.PI*2)<1e-9);
      const frame=layerFrame(p,seconds,Math.PI/2);
      for(let i=0;i<6;i++) {
        const [a,b]=frame.segments[i], [sourceA,sourceB]=p.segments[i];
        assert.ok(Math.abs(Math.hypot(...a.map((v,k)=>v-b[k]))-Math.hypot(...sourceA.map((v,k)=>v-sourceB[k])))<1e-9);
        assert.equal(a[2],p.height);assert.equal(b[2],p.height);
      }
    }
  }
});

test('cursor headings map to a full circle and the center dead zone retains the last heading', () => {
  for(const [x,y,angle] of [[0,-200,0],[200,-200,Math.PI/4],[200,0,Math.PI/2],[200,200,Math.PI*3/4],[0,200,Math.PI],[-200,200,-Math.PI*3/4],[-200,0,-Math.PI/2],[-200,-200,-Math.PI/4]]) {
    assert.ok(Math.abs(pointerRoll(x,y)-angle)<1e-12);
  }
  assert.equal(pointerRoll(0,0,Math.PI/2),Math.PI/2);
  assert.equal(pointerRoll(3,4,-Math.PI/2),-Math.PI/2);
});

test('the complete model lies sideways as one straight axis while its automatic spin continues', () => {
  const profiles=createLayerProfiles(), layout=canvasLayout(1440,720);
  const upright=projectedSegments(profiles.map(p=>layerFrame(p,1.25)),layout);
  const sideways=projectedSegments(profiles.map(p=>layerFrame(p,1.25,Math.PI/2)),layout);
  for(let i=0;i<upright.length;i++) for(const key of ['a','b']) {
    const a=upright[i][key], b=sideways[i][key];
    assert.ok(Math.abs(b.x-(layout.width/2-(a.y-layout.height/2)))<1e-9);
    assert.ok(Math.abs(b.y-(layout.height/2+(a.x-layout.width/2)))<1e-9);
    assert.equal(sideways[i].depth,upright[i].depth);
  }
  for(const roll of [0,Math.PI/4,Math.PI/2,Math.PI,-Math.PI/2]) {
    for(const p of profiles) {
      const center=projectPoint([0,0,p.height],roll);
      assert.ok(Math.abs(center.x*Math.cos(roll)+center.y*Math.sin(roll))<1e-9,'all floor centers stay on one axis');
      assert.deepEqual(layerFrame(p,1.25,roll).segments,layerFrame(p,1.25).segments);
    }
  }
  const top=projectPoint([0,0,profiles.at(-1).height],Math.PI/2);
  assert.ok(top.x>0&&Math.abs(top.y)<1e-9,'the upper end points right at 90 degrees');
  assert.notDeepEqual(layerFrame(profiles.at(-1),1).segments,layerFrame(profiles.at(-1),1.3).segments);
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

test('height-led framing keeps the middle floors in view at rest and preserves zoom across widths', () => {
  const profiles=createLayerProfiles();
  for(const [width,height] of [[320,505],[390,650],[1440,720],[2560,1100]]) {
    const layout=canvasLayout(width,height,3);
    assert.ok(layout.pixelWidth*layout.pixelHeight<=3000000);
    assert.ok(layout.ratio<=1.5);
    assert.equal(layout.scale,canvasLayout(width*2,height,3).scale,'narrow screens must not shrink the model');
    for(let step=0;step<=32;step++) for(const roll of [-Math.PI,-Math.PI*3/4,-Math.PI/2,-Math.PI/4,0,Math.PI/4,Math.PI/2,Math.PI*3/4,Math.PI]) {
      const lines=projectedSegments(profiles.map(p=>layerFrame(p,step*HERO_ROTATION_SECONDS/32,roll)),layout);
      assert.equal(lines.length,HERO_LINE_COUNT);
      const points=lines.flatMap(line=>[line.a,line.b]);
      for(const p of points) assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));
      if(roll===0) {
        const ys=points.map(p=>p.y), min=Math.min(...ys), max=Math.max(...ys);
        assert.ok(max-min>height*.7 && max-min<height*.82,'the eight floors keep the original framing scale');
        assert.ok(min>0 && max<height,'the middle floors fit within the hero at rest');
      }
    }
  }
});

test('angle smoothing is frame-rate independent and crosses the 180-degree seam by the short path', () => {
  const follow=fps=>{let value=0;for(let i=0;i<fps;i++)value=followAngle(value,Math.PI/2,1/fps);return value;};
  assert.ok(Math.abs(follow(30)-follow(120))<1e-12);
  const degree=Math.PI/180;
  const clockwise=followAngle(179*degree,-179*degree,.1);
  const counterclockwise=followAngle(-179*degree,179*degree,.1);
  assert.ok(clockwise>179*degree&&clockwise<181*degree);
  assert.ok(counterclockwise< -179*degree&&counterclockwise> -181*degree);
});

test('mouse positions lay the whole model down in wide and narrow viewports and leaving returns it upright', () => {
  const distance=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
  for(const [width,height] of [[1440,585],[390,650]]) {
    const h=harness({width,height}), cx=width/2, cy=100+height/2;
    h.enter();
    for(const [x,y,angle] of [[cx,100,0],[width,cy,Math.PI/2],[cx,100+height,Math.PI],[0,cy,-Math.PI/2],[cx+width/4,cy-width/4,Math.PI/4]]) {
      h.pointer(x,y);h.advance(180);
      assert.ok(distance(h.controller.roll,angle)<.001);
    }
    h.pointer(cx+1,cy+1);h.advance(120);
    assert.ok(distance(h.controller.roll,Math.PI/4)<.001,'the center does not trigger an unstable new heading');
    h.root.emit('pointerleave');h.advance(180);
    assert.ok(distance(h.controller.roll,0)<.001);
    assert.ok(h.controller.elapsed>15,'automatic spin keeps running throughout mouse movement');
    h.controller.destroy();
  }
});

test('horizontal travel adds two signed turns including its tail at different speeds and frame rates', () => {
  const simulate=(fps,seconds,direction,width)=>{
    let spin={angle:0,velocity:0},peak=0;
    const steps=Math.max(1,Math.round(fps*seconds));
    for(let i=0;i<steps+fps*4;i++) {
      if(i<steps) spin=addSpinImpulse(spin,direction*width/steps,width);
      peak=Math.max(peak,Math.abs(spin.velocity));
      spin=advanceSpin(spin,1/fps);
    }
    assert.ok(Math.abs(spin.angle-direction*Math.PI*4)<1e-5);
    assert.ok(Math.abs(spin.velocity)<1e-4);
    return peak;
  };
  for(const fps of [15,30,60,120]) for(const width of [390,1440]) for(const direction of [-1,1]) {
    const fast=simulate(fps,.25,direction,width);
    const slow=simulate(fps,2,direction,width);
    assert.ok(fast>slow*2,'a faster sweep produces a stronger peak rotation speed');
  }
});

test('momentum coasts after movement and opposite impulses brake or reverse the spin', () => {
  const right=addSpinImpulse({angle:0,velocity:0},720,1440);
  const coasting=advanceSpin(right,.28);
  assert.ok(coasting.angle>0&&coasting.velocity>0&&coasting.velocity<right.velocity);
  const braked=addSpinImpulse(coasting,-720,1440);
  assert.ok(braked.velocity<0);
  const later=advanceSpin(braked,1);
  assert.ok(later.angle<braked.angle);
  const profile=createLayerProfiles().at(-1);
  const idle=layerFrame(profile,0,Math.PI/2);
  const spinning=layerFrame(profile,0,Math.PI/2,Math.PI/2);
  assert.equal(spinning.roll,idle.roll,'momentum does not alter the shared model heading');
  assert.notDeepEqual(spinning.segments,idle.segments,'momentum rotates the geometry about its long axis');
  for(let i=0;i<6;i++) for(let end=0;end<2;end++) {
    const a=idle.segments[i][end],b=spinning.segments[i][end];
    assert.ok(Math.abs(a[0]+b[1]*(-1))<1e-9);
    assert.ok(Math.abs(a[1]+b[0])<1e-9);
    assert.equal(a[2],b[2]);
  }
});

test('real mouse sweeps add signed momentum without entry jumps, touch impulses or paused catch-up', () => {
  for(const fps of [15,60]) for(const width of [390,1440]) {
    const h=harness({width,height:650}),y=425;
    h.enter();h.advance(1,fps);
    h.root.emit('pointerenter',{clientX:0,pointerType:'mouse'});
    const before=h.controller.extraSpin;
    for(let i=1;i<=fps;i++){h.pointer(width*i/fps,y);h.advance(1,fps);}
    h.advance(fps*4,fps);
    assert.ok(Math.abs(h.controller.extraSpin-before-Math.PI*4)<1e-5);
    const after=h.controller.extraSpin;
    for(let i=1;i<=fps;i++){h.pointer(width*(1-i/fps),y);h.advance(1,fps);}
    h.advance(fps*4,fps);
    assert.ok(Math.abs(h.controller.extraSpin-after+Math.PI*4)<1e-5);
    const coast=h.controller.spinVelocity;
    h.root.emit('pointerleave');
    h.root.emit('pointerenter',{clientX:width,pointerType:'mouse'});
    h.pointer(width,y);
    assert.equal(h.controller.spinVelocity,coast,'re-entry only anchors the pointer');
    h.win.emit('scroll');h.pointer(0,y);
    assert.equal(h.controller.spinVelocity,coast,'scroll resets the previous pointer coordinate');
    h.pointer(width,y,'touch');
    assert.equal(h.controller.spinVelocity,coast,'touch scrolling adds no angular impulse');
    h.pointer(width,y);h.advance(5,fps);
    h.toggle.emit('click');
    const angle=h.controller.extraSpin,velocity=h.controller.spinVelocity;
    h.advance(fps*4,fps);
    assert.equal(h.controller.extraSpin,angle);assert.equal(h.controller.spinVelocity,velocity);
    h.toggle.emit('click');h.advance(1,fps);
    assert.equal(h.controller.extraSpin,angle,'resuming does not integrate hidden elapsed time');
    h.advance(fps,fps);
    assert.ok(h.controller.extraSpin>angle);
    h.controller.destroy();
  }
});

test('visible animation paints 48 lines in a single 30fps loop without image requests or layout reads per frame', () => {
  const h=harness();assert.equal(h.draws,0);h.enter();
  assert.equal(h.controller.layerCount,HERO_LAYER_COUNT);
  assert.equal(h.root.dataset.heroObjectCount,'1');assert.equal(h.root.dataset.heroLineCount,String(HERO_LINE_COUNT));
  assert.equal(h.controller.state,'running');
  const reads=h.reads,draws=h.draws;h.advance(120);
  assert.equal(h.frames.size,1);assert.equal(h.reads,reads);
  assert.ok(h.draws-draws>=58*HERO_LINE_COUNT&&h.draws-draws<=61*HERO_LINE_COUNT);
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

test('opening and closing navigation keeps automatic spin, momentum and a single animation loop running', () => {
  const h=harness();h.enter();h.advance(60);
  h.pointer(0,392.5);h.pointer(1440,392.5);
  const elapsed=h.controller.elapsed,angle=h.controller.extraSpin,draws=h.draws;
  h.overlay(true);
  assert.equal(h.controller.state,'running');
  h.advance(30);
  assert.ok(h.controller.elapsed>elapsed);
  assert.ok(h.controller.extraSpin>angle);
  assert.ok(h.draws>draws);
  assert.equal(h.frames.size,1);
  const openElapsed=h.controller.elapsed;
  h.overlay(false);h.advance(30);
  assert.equal(h.controller.state,'running');
  assert.ok(h.controller.elapsed>openElapsed);
  assert.equal(h.frames.size,1);
  h.controller.destroy();
});

test('pause, hidden tabs, design routes and offscreen hero freeze time and resume without a jump', () => {
  const h=harness();h.enter();h.advance(60);
  const freeze=action=>{const elapsed=h.controller.elapsed;action();h.advance(600);assert.equal(h.frames.size,0);assert.equal(h.controller.elapsed,elapsed);};
  freeze(()=>h.toggle.emit('click'));assert.equal(h.toggle.attrs['aria-pressed'],'true');
  h.toggle.emit('click');h.advance(2);
  freeze(()=>{h.doc.hidden=true;h.doc.emit('visibilitychange');});
  h.doc.hidden=false;h.doc.emit('visibilitychange');h.advance(2);
  freeze(()=>h.overlay(true,'design-open'));h.overlay(false,'design-open');h.advance(2);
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
  assert.equal((svg.match(/<path /g)||[]).length,HERO_LINE_COUNT);
  const html=await readFile(new URL('../site/index.html',import.meta.url),'utf8');
  assert.ok(html.includes('assets/hero-rhino-fallback.svg'));assert.ok(!html.includes('assets/hero-line-01.svg'));
  reduced.controller.destroy();
});

test('a drawing failure cancels the loop and restores the static Rhino artwork', () => {
  const h=harness();h.enter();h.advance(10);h.fail();h.advance(10);
  assert.equal(h.frames.size,0);assert.equal(h.controller.state,'static');assert.equal(h.root.dataset.heroMode,'static');
  assert.equal(h.canvas.hidden,true);assert.equal(h.toggle.hidden,true);h.controller.destroy();
});
