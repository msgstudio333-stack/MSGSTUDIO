// One layered object keeps the original four Figma strokes together.
export const HERO_LAYER_COUNT = 30;
export const HERO_OBJECT_COUNT = 1;
export const HERO_SCALE = 2;
export const HERO_MOTION_SPEED = 2;
export const HERO_FRAME_MS = 1000 / 30;
export const HERO_SLICES = Object.freeze([
  { src: '/assets/hero-line-01.svg', node: '2315:13', x: -729, y: -518, width: 1458, height: 347 },
  { src: '/assets/hero-line-02.svg', node: '2315:14', x: -729, y: -173, width: 1458, height: 346 },
  { src: '/assets/hero-line-03.svg', node: '2315:15', x: -729, y: -173, width: 1458, height: 347 },
  { src: '/assets/hero-line-04.svg', node: '2315:16', x: -729, y: 171, width: 1458, height: 347 }
]);
export const HERO_OBJECT_SLICES = Object.freeze([[0, 1, 2, 3]]);
const TAU = Math.PI * 2;
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export function createLayerProfiles() {
  return Array.from({ length: HERO_LAYER_COUNT }, (_, index) => ({
    index, group: 0,
    phase: .7 - index * .04,
    // Shared period preserves staggered turning without long-running drift.
    period: 21,
    lag: .16 + index * .014,
    y: (index - 14.5) * 8,
    z: (index - 14.5) * 5.5
  }));
}
export function rotationAt(profile, seconds) {
  const turn = seconds * HERO_MOTION_SPEED * TAU / profile.period;
  return profile.phase + turn + .14 * Math.sin(turn + profile.index * .16);
}
export function followPointer(current, target, dt, lag) {
  const amount = 1 - Math.exp(-Math.max(0, dt) / lag);
  return current + (clamp(target, -1, 1) - current) * amount;
}
function rotate(point, yaw, pitch, roll = 0) {
  const a = point.x * Math.cos(yaw) + point.z * Math.sin(yaw);
  const b = -point.x * Math.sin(yaw) + point.z * Math.cos(yaw);
  const y = point.y * Math.cos(pitch) - b * Math.sin(pitch);
  return {
    x: a * Math.cos(roll) - y * Math.sin(roll),
    y: a * Math.sin(roll) + y * Math.cos(roll),
    z: point.y * Math.sin(pitch) + b * Math.cos(pitch)
  };
}
export function layerFrame(profile, seconds, pointer = { x: 0, y: 0 }) {
  const motionSeconds = seconds * HERO_MOTION_SPEED;
  const yaw = rotationAt(profile, seconds) + pointer.x * .35;
  const pitch = .08 * Math.sin(motionSeconds * .23 + profile.index * .14) + pointer.y * .12;
  const roll = .035 * Math.sin(motionSeconds * .17 + profile.index * .19);
  const view = point => rotate(point, -.12 + pointer.x * .16, -.24 + pointer.y * .18);
  return {
    profile,
    origin: view({ x: 0, y: profile.y, z: profile.z }),
    horizontal: view(rotate({ x: 1, y: 0, z: 0 }, yaw, pitch, roll)),
    vertical: view(rotate({ x: 0, y: 1, z: 0 }, yaw, pitch, roll)),
    opacity: .32 + .4 * Math.abs(Math.cos(yaw))
  };
}
export function canvasLayout(width, height, devicePixelRatio = 1) {
  width = Math.max(1, width); height = Math.max(1, height);
  const ratio = Math.min(Math.max(.5, devicePixelRatio), 1.5, Math.sqrt(3000000 / (width * height)));
  return {
    width, height, ratio,
    pixelWidth: Math.max(1, Math.floor(width * ratio)),
    pixelHeight: Math.max(1, Math.floor(height * ratio)),
    scale: HERO_SCALE * Math.min(width * .86 / 1458, height * .95 / 1860)
  };
}
export function objectCenter(layout) {
  return { x: layout.width / 2, y: layout.height / 2 };
}
export function drawHeroFrame(context, images, frames, layout) {
  const { ratio, scale } = layout;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, layout.pixelWidth, layout.pixelHeight);
  // A shared affine projection per plane preserves the original SVG geometry.
  for (const frame of [...frames].sort((a, b) => b.origin.z - a.origin.z)) {
    const s = scale * 3000 / (3000 + frame.origin.z);
    const center = objectCenter(layout, frame.profile.group);
    context.globalAlpha = frame.opacity;
    context.setTransform(
      frame.horizontal.x * s * ratio, frame.horizontal.y * s * ratio,
      frame.vertical.x * s * ratio, frame.vertical.y * s * ratio,
      (center.x + frame.origin.x * s) * ratio,
      (center.y + frame.origin.y * s) * ratio
    );
    HERO_OBJECT_SLICES[frame.profile.group].forEach(index => {
      const slice = HERO_SLICES[index];
      context.drawImage(images[index], slice.x, slice.y);
    });
  }
  context.globalAlpha = 1;
  context.setTransform(1, 0, 0, 1, 0, 0);
}
