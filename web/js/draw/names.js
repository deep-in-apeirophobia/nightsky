import { moon } from '../astronomy/stars.js';
import { ctx, textSprite } from './canvas.js';
import { colors } from './colors.js';
import { reducedMotion } from '../lib/dom.js';
import { clamp, max } from '../lib/math.js';
import { view } from '../state.js';

// The names on the live sky. Each one keeps its side of the star until something has been in the way
// for a while, then fades out, and returns only where there is room.
//
// A name has a `key`, its `text`, `color` and `bold`, `at` (where its star is now) and `slots` (offsets
// from there to try, best first). `slot` is the one it holds, or -1.
const names = new Map();
const HEIGHT = 10; // half a line of text

export const isNamed = (key) => names.has(key);
export const clearNames = () => names.clear();

// Offsets that put a name below, above, right or left of a star.
export function slotsBeside(star, big = false) {
  const size = star === moon ? moon.r : 0,
    gap = (big ? 21 : 18) + max(0, size - 5),
    half = textSprite(star.name, colors.white, big).half + 13 + size;
  return [
    [0, gap],
    [0, -gap],
    [half, 0],
    [-half, 0],
  ];
}

// `slack` lets a name that is already showing overlap its neighbours a little.
function fits(name, [dx, dy], taken, slack) {
  const x = name.x + dx,
    y = name.y + dy,
    w = name.sprite.half + 4 - slack,
    h = HEIGHT - slack,
    edge = slack ? w * 0.4 : w + 6;
  if (x < edge || x > view.w - edge) return false;
  return !taken.some(
    ([left, top, right, bottom]) => x + w > left && x - w < right && y + h > top && y - h < bottom,
  );
}

function hold(name, slot, taken) {
  name.slot = slot;
  name.offset = name.slots[slot];
  const x = name.x + name.offset[0],
    y = name.y + name.offset[1],
    w = name.sprite.half + 4;
  taken.push([x - w, y - HEIGHT, x + w, y + HEIGHT]);
}

function drawName({ sprite, x, y, offset, alpha }) {
  const width = sprite.width / view.scale,
    height = sprite.height / view.scale;
  ctx.globalAlpha = alpha * alpha * (3 - 2 * alpha);
  ctx.drawImage(sprite, x + offset[0] - width / 2, y + offset[1] - height / 2, width, height);
}

// Draws the names `wanted` outside the boxes `taken`. Returns true while any is fading or waiting.
export function drawNames(wanted, taken, dt) {
  const listed = new Map();
  for (const want of wanted) {
    if (listed.has(want.key)) continue;
    const name = names.get(want.key) ?? { alpha: 0, slot: -1, wait: 0 };
    Object.assign(name, want);
    [name.x, name.y] = name.at();
    name.sprite = textSprite(name.text, name.color, name.bold);
    names.set(want.key, name);
    listed.set(want.key, name);
  }
  // Names already showing choose first.
  for (const name of listed.values()) {
    if (name.slot < 0) continue;
    name.wait = fits(name, name.slots[name.slot], taken, 5) ? 0 : name.wait + dt;
    if (name.wait > 0.5) {
      name.slot = -1;
      name.wait = 0;
    } else hold(name, name.slot, taken);
  }
  for (const name of listed.values()) {
    if (name.slot >= 0 || name.alpha > 0.03) continue;
    const slot = name.slots.findIndex((offset) => fits(name, offset, taken, 0)),
      turningFast = view.pace > 420;
    name.wait = slot < 0 || turningFast ? 0 : name.wait + dt;
    if (slot >= 0 && (name.wait > 0.22 || reducedMotion)) {
      name.wait = 0;
      hold(name, slot, taken);
    }
  }
  let restless = false;
  for (const [key, name] of names) {
    if (!listed.has(key)) {
      name.slot = -1;
      [name.x, name.y] = name.at();
    }
    const goal = name.slot < 0 ? 0 : 1;
    name.alpha = reducedMotion ? goal : clamp(name.alpha + (goal ? dt / 0.9 : -dt / 0.65), 0, 1);
    if (name.alpha !== goal || name.wait) restless = true;
    if (name.alpha) drawName(name);
    else if (!listed.has(key)) names.delete(key);
  }
  ctx.globalAlpha = 1;
  return restless;
}
