import { RHINO_MODEL } from './hero-rhino-data.js';

export { RHINO_MODEL };
const visibleLayers = RHINO_MODEL.layers.slice(2, -2);
export const HERO_LAYER_COUNT = visibleLayers.length;
export const HERO_OBJECT_COUNT = 1;
export const HERO_LINE_COUNT = visibleLayers.reduce((count, layer) => count + layer.segments.length, 0);
export const HERO_FRAME_MS = 1000 / 30;
// One full automatic turn every three seconds; pointer limits are center-relative.
export const HERO_ROTATION_SECONDS = 3;
export const HERO_ROLL_LAG = .22;
export const HERO_SWEEP_TURNS = 2;
export const HERO_SPIN_DRAG = .28;
// Height drives the framing; the hero viewport crops oversize artwork.
export const HERO_HEIGHT_FILL = 1.2;
const FADE_IN_SECONDS = .1;
const RETURN_FADE_IN_SECONDS = .3;
const FADE_HOLD_SECONDS = 5;
const FADE_OUT_SECONDS = .4;
const FADE_IN_LAYER_INTERVAL = .03;
const FADE_OUT_LAYER_INTERVAL = .145;
const TOP_LAYER_INDEX = HERO_LAYER_COUNT - 1;
const FIRST_FADE_OUT_START = TOP_LAYER_INDEX * FADE_IN_LAYER_INTERVAL + FADE_IN_SECONDS + FADE_HOLD_SECONDS;
const FADE_CYCLE_SECONDS = FIRST_FADE_OUT_START + TOP_LAYER_INDEX * FADE_OUT_LAYER_INTERVAL + FADE_OUT_SECONDS;
const TAU = Math.PI * 2;
const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function createLayerProfiles() {
  return visibleLayers.map((layer, index) => ({
    index, name: layer.name, sourceLayerIndex: layer.sourceLayerIndex,
    height: layer.height - RHINO_MODEL.center[2], segments: layer.segments,
    // Start from the exact saved model; the top floor leads the lower floors.
    delay: (HERO_LAYER_COUNT - 1 - index) * .055
  }));
}

export function rotationAt(profile, seconds) {
  const turn = Math.max(0, seconds - profile.delay) * TAU / HERO_ROTATION_SECONDS;
  const offset = profile.index * .21;
  return turn + .08 * (Math.sin(turn + offset) - Math.sin(offset));
}

// Use physical pointer distances so the heading matches the visible cursor direction.
export function pointerRoll(offsetX, offsetY, previous = 0) {
  if (Math.hypot(offsetX, offsetY) < 24) return previous;
  return Math.atan2(offsetX, -offsetY);
}

export function followAngle(current, target, dt, lag = HERO_ROLL_LAG) {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * (1 - Math.exp(-Math.max(0, dt) / lag));
}

// Each horizontal displacement injects a signed angular impulse.
// Its remaining integral is exactly two extra turns per full viewport traversal.
export function addSpinImpulse(spin, deltaX, width) {
  const distance = clamp(deltaX / Math.max(1, width), -1, 1);
  return { angle: spin.angle, velocity: spin.velocity + distance * TAU * HERO_SWEEP_TURNS / HERO_SPIN_DRAG };
}

export function advanceSpin(spin, dt) {
  const decay = Math.exp(-Math.max(0, dt) / HERO_SPIN_DRAG);
  return { angle: spin.angle + spin.velocity * HERO_SPIN_DRAG * (1 - decay), velocity: spin.velocity * decay };
}

function layerOpacity(index, seconds) {
  const fadeOutStart = FIRST_FADE_OUT_START + (TOP_LAYER_INDEX - index) * FADE_OUT_LAYER_INTERVAL;
  const timeSinceFirstFadeOut = seconds - (fadeOutStart + FADE_OUT_SECONDS);
  let fadeIn = (seconds - index * FADE_IN_LAYER_INTERVAL) / FADE_IN_SECONDS;
  let fadeOutRemaining = -timeSinceFirstFadeOut;
  if (timeSinceFirstFadeOut >= 0) {
    const timeSinceFadeOut = timeSinceFirstFadeOut % FADE_CYCLE_SECONDS;
    fadeIn = timeSinceFadeOut / RETURN_FADE_IN_SECONDS;
    fadeOutRemaining = FADE_CYCLE_SECONDS - timeSinceFadeOut;
  }
  const fadeOut = fadeOutRemaining / FADE_OUT_SECONDS;
  const progress = clamp(Math.min(fadeIn, fadeOut), 0, 1);
  return progress * progress * (3 - 2 * progress);
}

// Coordinates remain in Rhino's right-handed XYZ system: Z is the vertical axis.
export function layerFrame(profile, seconds, roll = 0, extraSpin = 0) {
  const yaw = rotationAt(profile, seconds) + extraSpin;
  const cosine = Math.cos(yaw), sine = Math.sin(yaw);
  const segments = profile.segments.map(segment => segment.map(([rawX, rawY]) => {
    const x = rawX - RHINO_MODEL.center[0], y = rawY - RHINO_MODEL.center[1];
    return [x * cosine - y * sine, x * sine + y * cosine, profile.height];
  }));
  return { profile, segments, roll, opacity: layerOpacity(profile.index, seconds) };
}

export function projectPoint(point, roll = 0) {
  const { right, up, towardViewer, distance } = RHINO_MODEL.camera;
  const depth = dot(point, towardViewer);
  const perspective = distance / Math.max(distance * .2, distance - depth);
  const x = dot(point, right) * perspective, y = -dot(point, up) * perspective;
  const cosine = Math.cos(roll), sine = Math.sin(roll);
  return { x: x * cosine - y * sine, y: x * sine + y * cosine, depth };
}

// A fixed envelope keeps zoom steady while the viewport clips oversize strokes.
const radius = Math.max(...RHINO_MODEL.layers.flatMap(layer => layer.segments.flatMap(segment => segment.map(([x, y]) => Math.hypot(x - RHINO_MODEL.center[0], y - RHINO_MODEL.center[1])))));
const halfHeight = (RHINO_MODEL.bounds.max[2] - RHINO_MODEL.bounds.min[2]) / 2;
// Screen-plane roll preserves depth; this bound also covers every automatic spin.
const maxDepth = Math.hypot(radius, halfHeight);
export const HERO_VIEW_SIZE = Object.freeze(RHINO_MODEL.motionEnvelope);

export function canvasLayout(width, height, devicePixelRatio = 1) {
  width = Math.max(1, width); height = Math.max(1, height);
  const ratio = Math.min(Math.max(.5, devicePixelRatio), 1.5, Math.sqrt(3000000 / (width * height)));
  return {
    width, height, ratio,
    pixelWidth: Math.max(1, Math.floor(width * ratio)),
    pixelHeight: Math.max(1, Math.floor(height * ratio)),
    scale: height * HERO_HEIGHT_FILL / HERO_VIEW_SIZE.height
  };
}

export function projectedSegments(frames, layout) {
  return frames.flatMap(frame => frame.segments.map(segment => {
    const [a, b] = segment.map(point => projectPoint(point, frame.roll));
    return {
      layer: frame.profile.index,
      opacity: frame.opacity,
      a: { x: layout.width / 2 + a.x * layout.scale, y: layout.height / 2 + a.y * layout.scale },
      b: { x: layout.width / 2 + b.x * layout.scale, y: layout.height / 2 + b.y * layout.scale },
      depth: (a.depth + b.depth) / 2
    };
  })).sort((a, b) => a.depth - b.depth);
}

export function drawHeroFrame(context, frames, layout) {
  const { ratio } = layout;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, layout.pixelWidth, layout.pixelHeight);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.strokeStyle = '#171717';
  context.lineWidth = 2;
  context.lineCap = 'round';
  for (const segment of projectedSegments(frames, layout)) {
    context.globalAlpha = clamp(.66 + segment.depth / (maxDepth * 4), .4, .88) * segment.opacity;
    context.beginPath();
    context.moveTo(segment.a.x, segment.a.y);
    context.lineTo(segment.b.x, segment.b.y);
    context.stroke();
  }
  context.globalAlpha = 1;
  context.setTransform(1, 0, 0, 1, 0, 0);
}


