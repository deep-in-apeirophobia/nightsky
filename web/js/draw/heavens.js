// The colour of the live sky, from the horizon up to the zenith.

import { ctx } from './canvas.js';
import { colors, faded } from './colors.js';
import { DEG, asin, clamp, hypot, max, seededRandom, sin } from '../lib/math.js';
import { options, view } from '../state.js';

let grain;
// A fine noise over the sky, which keeps its gradients from showing as bands.
function grainPattern() {
  const tile = document.createElement('canvas'),
    random = seededRandom(77);
  tile.width = tile.height = 256;
  const g = tile.getContext('2d'),
    pixels = g.createImageData(256, 256);
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data.fill(random() > 0.5 ? 255 : 0, i, i + 3);
    pixels.data[i + 3] = random() * 13;
  }
  g.putImageData(pixels, 0, 0);
  return ctx.createPattern(tile, 'repeat');
}

export function paintHeavens() {
  const pitch = max(asin(clamp(view.pose.forward[2], -1, 1)), -1.35);
  // The way down the screen, which tilts with the phone.
  let down = [view.pose.right[2], -view.pose.up[2]];
  const length = hypot(...down);
  down = length < 0.0001 ? [0, -1] : down.map((v) => v / length);
  // How far along it an altitude lies, from the centre of the view.
  const along = (altitude) => 2 * view.focal * Math.tan((altitude * DEG - pitch) / 2),
    point = (distance) => [view.w / 2 + down[0] * distance, view.cy + down[1] * distance],
    zenith = along(90),
    horizon = along(0),
    share = (altitude) => clamp((zenith - along(altitude)) / (zenith - horizon), 0, 1),
    radius = (2 * view.focal) / sin(pitch);
  // Lines of equal altitude are circles here. Near the horizon they are almost straight.
  const fill = (stops) => {
    const gradient =
      pitch > 0.06
        ? ctx.createRadialGradient(...point(zenith), 0, ...point(horizon + radius), radius)
        : ctx.createLinearGradient(...point(zenith), ...point(horizon));
    for (const [at, color] of stops) gradient.addColorStop(at, color);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, view.w, view.h);
  };
  fill(colors.heavens.map(([altitude, color]) => [share(altitude), color]));
  // City light rises from the horizon.
  if (options.faintest < 5) {
    const haze = colors.heavens.at(-1)[1];
    fill([
      [share(50), faded(haze)],
      [1, faded(haze, options.faintest < 4 ? 0.55 : 0.28)],
    ]);
  }
  grain ??= grainPattern();
  ctx.fillStyle = grain;
  ctx.fillRect(0, 0, view.w, view.h);
}
