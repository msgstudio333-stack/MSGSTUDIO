(() => {
  'use strict';
  const stage = document.querySelector('[data-ribbons-stage]');
  if (!stage || !window.IntersectionObserver || !window.ResizeObserver) return;
  const scene = document.querySelector('[data-ribbons-scene]');
  const svg = stage.querySelector('.ribbons-physics');
  const toggle = stage.querySelector('.ribbons-toggle');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const NS = 'http://www.w3.org/2000/svg';
  const WIDTH = 1920, STEP = 1000 / 60;
  const MASS_UNIT = 30; // Relative weight 1 maps to 30 Matter mass units.
  // Half the previous release interval = twice the emission rate.
  const MIN_INTERVAL = 450, MAX_INTERVAL = 1200, MAX_BARS = 36;
  const MAX_ANGULAR_SPEED = .006, ANGULAR_DAMPING = .992;
  const between = (min, max) => min + Math.random() * (max - min);
  // Original SVG lengths, colours and thickness; responsive world width 1920.
  // Length-specific drag creates overtaking; shared lanes create real contacts.
  // Angular damping and a speed limit prevent repeated fast spins.
  const bars = [
    { kind: 'long', length: Math.hypot(700.873 - 138.981, 385.07 - 60.8952), color: '#D21577', drag: .029, weight: .5 },
    { kind: 'medium', length: Math.hypot(484.217 - 19.9886, 34.6476 - 302.466), color: '#FF7314', drag: .019, fallSpeed: 3, weight: 6 },
    { kind: 'short', length: Math.hypot(1160.93 - 907.931, 302.359 - 156.359), color: '#D21577', drag: .0115, weight: 2 }
  ];
  // Each group releases long -> orange -> short into overlapping lanes.
  // Positions and angles belong to the pattern, independently of bar length.
  const patterns = [
    { id: 'left-gather', releases: [
      { x: 820, angle: -.30, vx: .42 }, { x: 1000, angle: .42, vx: -.25 }, { x: 1140, angle: -.58, vx: -.50 }
    ] },
    { id: 'right-gather', releases: [
      { x: 1320, angle: .50, vx: -.40 }, { x: 1160, angle: -.38, vx: .20 }, { x: 1040, angle: .24, vx: .50 }
    ] },
    { id: 'center-cross', releases: [
      { x: 1050, angle: .12, vx: .10 }, { x: 1220, angle: -.64, vx: -.35 }, { x: 1110, angle: .60, vx: .25 }
    ] }
  ];
  let library, engine, bodies = [], elements = [], spawned = 0;
  let inView = false, userPaused = false, frame = null, previous = null;
  let accumulator = 0, elapsed = 0, nextSpawn = 0, height = 2800, walls = [];

  function measure() {
    if (!stage.clientWidth) return;
    height = stage.clientHeight / stage.clientWidth * WIDTH + WIDTH * .6;
    svg.setAttribute('viewBox', `0 0 ${WIDTH} ${height}`);
    if (!engine) return;
    const { Bodies, Composite } = window.Matter;
    walls.forEach(wall => Composite.remove(engine.world, wall));
    walls = [-50, WIDTH + 50].map(x => Bodies.rectangle(x, (height - 1000) / 2, 100, height + 2200, { isStatic: true }));
    Composite.add(engine.world, walls);
  }
  function loadPhysics() {
    if (!library) library = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = (globalThis.location?.origin === 'https://msgstudio333-stack.github.io' ? './' : '/') + 'assets/matter-0.20.0.min.js';
      script.onload = () => window.Matter ? resolve(window.Matter) : reject(Error('Physics unavailable'));
      script.onerror = reject;
      document.head.append(script);
    });
    return library;
  }
  function allowed() {
    return inView && !userPaused && !document.hidden && !motion.matches &&
      !document.body.classList.contains('design-open') && !document.querySelector('dialog[open]');
  }
  function pause() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null; previous = null; accumulator = 0;
    if (stage.dataset.ribbonsState === 'running') stage.dataset.ribbonsState = 'paused';
  }
  function removeBar(index) {
    window.Matter.Composite.remove(engine.world, bodies[index]);
    elements[index].remove(); bodies.splice(index, 1); elements.splice(index, 1);
  }
  function draw() {
    for (let i = bodies.length - 1; i >= 0; i--) {
      const body = bodies[i];
      if (body.bounds.min.y > height + 100) { removeBar(i); continue; }
      elements[i].setAttribute('transform',
        `translate(${body.position.x.toFixed(3)} ${body.position.y.toFixed(3)}) rotate(${(body.angle * 180 / Math.PI).toFixed(3)})`);
    }
  }
  function spawn() {
    const { Bodies, Body, Composite, Query } = window.Matter;
    const slot = spawned % bars.length;
    const spec = bars[slot];
    const pattern = patterns[Math.floor(spawned / bars.length) % patterns.length];
    const release = pattern.releases[slot];
    const angle = release.angle + between(-.06, .06);
    const halfHeight = (Math.abs(Math.sin(angle)) * spec.length + Math.abs(Math.cos(angle)) * 80) / 2;
    const body = Bodies.rectangle(release.x + between(-28, 28), -halfHeight - 16, spec.length, 80, {
      angle, restitution: .16, friction: .18,
      frictionAir: spec.drag + between(-.0005, .0005),
      plugin: { ribbon: { kind: spec.kind, pattern: pattern.id, fallSpeed: spec.fallSpeed ?? 1 } }
    });
    // Update mass, density and rotational inertia together, before any contact.
    Body.setMass(body, spec.weight * MASS_UNIT);
    // If entry is obstructed, start above it without introducing overlap.
    while (Query.collides(body, bodies).length) Body.translate(body, { x: 0, y: -halfHeight * 2 - 24 });
    Body.setVelocity(body, { x: release.vx + between(-.08, .08), y: 0 });
    Body.setAngularVelocity(body, between(-.002, .002));
    if (bodies.length >= MAX_BARS) removeBar(0);
    const rect = document.createElementNS(NS, 'rect');
    rect.setAttribute('x', String(-spec.length / 2)); rect.setAttribute('y', '-40');
    rect.setAttribute('width', String(spec.length)); rect.setAttribute('height', '80');
    rect.setAttribute('fill', spec.color);
    rect.setAttribute('data-ribbon-length', spec.kind);
    rect.setAttribute('data-ribbon-pattern', pattern.id);
    rect.setAttribute('data-ribbon-speed', String(spec.fallSpeed ?? 1));
    rect.setAttribute('data-ribbon-weight', String(spec.weight));
    svg.append(rect); bodies.push(body); elements.push(rect); spawned++;
    Composite.add(engine.world, body);
  }
  function tick(time) {
    frame = null;
    if (!allowed()) { pause(); return; }
    accumulator += previous === null ? STEP : Math.min(time - previous, 50);
    previous = time;
    while (accumulator >= STEP) {
      elapsed += STEP;
      if (elapsed + .001 >= nextSpawn) { spawn(); nextSpawn += between(MIN_INTERVAL, MAX_INTERVAL); }
      // Scale free-fall velocity at equal elapsed time without changing the
      // other bars or multiplying collision impulses / angular velocity.
      bodies.forEach(body => {
        const extra = body.plugin.ribbon.fallSpeed - 1;
        if (extra) window.Matter.Body.applyForce(body, body.position, {
          x: 0, y: body.mass * engine.gravity.y * engine.gravity.scale * extra
        });
      });
      window.Matter.Engine.update(engine, STEP);
      // Keep the solver's contact response, then dissipate rotational energy.
      // No forced angle/keyframes: collision direction remains physical.
      bodies.forEach(body => window.Matter.Body.setAngularVelocity(body,
        Math.max(-MAX_ANGULAR_SPEED, Math.min(MAX_ANGULAR_SPEED, body.angularVelocity * ANGULAR_DAMPING))));
      accumulator -= STEP;
    }
    draw(); frame = requestAnimationFrame(tick);
  }
  function resume() {
    if (!engine || !allowed() || frame !== null) return;
    stage.dataset.ribbonsState = 'running';
    frame = requestAnimationFrame(tick);
  }
  function reset() {
    pause();
    const { Engine, Composite } = window.Matter;
    if (engine) { Composite.clear(engine.world, false); Engine.clear(engine); }
    engine = Engine.create({ gravity: { x: 0, y: .22, scale: .001 }, positionIterations: 6, velocityIterations: 6 });
    bodies = []; elements = []; walls = []; spawned = 0; elapsed = 0; nextSpawn = STEP;
    measure(); svg.replaceChildren(); svg.removeAttribute('hidden'); toggle.hidden = false;
    stage.dataset.ribbonsState = 'paused'; resume();
  }
  async function sync() {
    if (motion.matches) {
      pause(); svg.setAttribute('hidden', ''); toggle.hidden = true;
      stage.dataset.ribbonsState = 'static'; return;
    }
    if (engine && stage.dataset.ribbonsState === 'static') {
      svg.removeAttribute('hidden'); toggle.hidden = false;
      stage.dataset.ribbonsState = 'paused';
    }
    if (!allowed()) { pause(); return; }
    try {
      await loadPhysics(); if (!allowed()) return;
      if (!engine) reset(); else resume();
    } catch {
      pause(); svg.setAttribute('hidden', ''); toggle.hidden = true;
      stage.dataset.ribbonsState = 'static';
    }
  }
  toggle.addEventListener('click', () => {
    userPaused = !userPaused;
    toggle.textContent = userPaused ? 'PLAY ↗' : 'PAUSE Ⅱ';
    toggle.setAttribute('aria-label', userPaused ? '막대 애니메이션 재생' : '막대 애니메이션 일시 정지');
    sync();
  });
  // Observe the shared scene, including the area behind the block SVG.
  new IntersectionObserver(entries => { inView = entries[0].isIntersecting; sync(); }, { threshold: 0 }).observe(scene);
  new ResizeObserver(measure).observe(stage);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pagehide', pause);
  window.addEventListener('pageshow', sync);
  motion.addEventListener('change', sync);
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  const dialogs = new MutationObserver(sync);
  document.querySelectorAll('dialog').forEach(dialog => dialogs.observe(dialog, { attributes: true, attributeFilter: ['open'] }));
})();
