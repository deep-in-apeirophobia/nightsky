import { main } from '../lib/dom.js';

// The colours to draw with, read from the stylesheet so that red light reaches the canvas too.
export const colors = {};

const caches = [];
// Calls `forget` when the colours or the size of the screen change, to drop what was drawn for the old ones.
export const onRepaint = (forget) => caches.push(forget);
export const repaint = () => caches.forEach((forget) => forget());

export const cssColor = (name) => getComputedStyle(main).getPropertyValue(`--${name}`).trim();

const channels = (color) =>
  color[0] === '#'
    ? color.match(/\w\w/g).map((pair) => parseInt(pair, 16))
    : color
        .match(/[\d.]+/g)
        .slice(0, 3)
        .map(Number);

// `color` at another opacity.
export const faded = (color, alpha = 0) => `rgba(${channels(color)},${alpha})`;

// `share` (0–1) of `b` in `a`.
export function mix(a, b, share) {
  const to = channels(b);
  return `rgb(${channels(a).map((v, i) => Math.round(v + (to[i] - v) * share))})`;
}

export function updateColors() {
  const [black, white, blue, amber, cyan, violet, red] = [
    'ink',
    'paper',
    'blue',
    'gold',
    'cyan',
    'violet',
    'red',
  ].map((name) => `rgb(${channels(cssColor(name))})`);
  const night = mix(black, blue, 0.12),
    sky = mix(black, cyan, 0.36);
  Object.assign(colors, {
    black,
    white,
    blue,
    amber,
    cyan,
    violet,
    red,
    font: cssColor('font-sans'),
    // Plain, warm and cool stars.
    stars: { plain: white, warm: mix(white, amber, 0.44), cool: mix(white, cyan, 0.22) },
    // The live sky, by altitude.
    heavens: [
      [90, mix(black, blue, 0.065)],
      [62, night],
      [33, sky],
      [17, mix(sky, violet, 0.26)],
      [6, mix(violet, amber, 0.5)],
      [0, mix(white, amber, 0.42)],
    ],
    // Its hills, from the farthest to the nearest.
    land: [mix(night, violet, 0.24), mix(night, cyan, 0.12), night, mix(black, blue, 0.03)],
  });
  repaint();
}
