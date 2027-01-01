import { directionName } from '../astronomy/coordinates.js';
import { ctx, label } from './canvas.js';
import { colors } from './colors.js';
import { hillHeight, hills, landOutline, landOutside } from './hills.js';
import { DEG } from '../lib/math.js';
import { projectAngles } from '../sky/projection.js';
import { motion, view } from '../state.js';

export function paintLand() {
  const step = view.zoom > 3 ? 0.25 : 0.5;
  hills.forEach(({ trees }, row) => {
    ctx.fillStyle = colors.land[row];
    const outline = landOutline(row, step);
    ctx.beginPath();
    for (const point of outline) ctx.lineTo(...point);
    ctx.closePath();
    // Around an outline that encloses the sky, fill everything outside it.
    const far = 9 * view.focal;
    if (landOutside(outline)) ctx.rect(view.w / 2 - far, view.cy - far, 2 * far, 2 * far);
    ctx.fill('evenodd');
    ctx.beginPath();
    for (const tree of trees) traceTree(tree, hillHeight(row, tree.azimuth) - 0.12);
    ctx.fill();
  });
  if (motion.tracking || view.settling) nameDirections();
}

function traceTree({ azimuth, height, width }, ground) {
  const [x, y] = projectAngles(azimuth, ground),
    // Judge by zoom alone, so detail doesn't flicker as a tree crosses the view.
    tall = height * (0.45 + 0.55 * view.relief),
    size = tall * DEG * view.focal,
    edge = 40 + size * 2;
  if (size < 1.2 || x < -edge || x > view.w + edge || y < -edge || y > view.h + edge) return;
  const [topX, topY] = projectAngles(azimuth, ground + tall),
    dx = topX - x,
    dy = topY - y,
    // A spot `up` the trunk and `out` to one side, both as shares of the tree's height.
    spot = (up, out) => ctx.lineTo(x + dx * up - dy * out, y + dy * up + dx * out),
    tiers = size < 6 ? 1 : size < 18 ? 4 : 8;
  // Down one side and back up the other, with a notch under each tier of branches.
  const tier = (i) => {
    const out = (0.2 * width * (i + 1.2)) / tiers;
    return { up: 1 - (i + 1) / (tiers + 0.35), out, inner: out * 0.42 };
  };
  ctx.moveTo(topX, topY);
  for (let i = 0; i < tiers; i++) {
    const { up, out, inner } = tier(i);
    spot(up, out);
    spot(up + 0.03, inner);
  }
  for (let i = tiers - 1; i >= 0; i--) {
    const { up, out, inner } = tier(i);
    spot(up + 0.03, -inner);
    spot(up, -out);
  }
  ctx.closePath();
}

// While the view follows a phone there is no compass strip, so the directions stand on the land.
function nameDirections() {
  for (let azimuth = 0; azimuth < 360; azimuth += 45) {
    const [x, y] = projectAngles(azimuth, -2.5);
    if (x > -20 && x < view.w + 20 && y > -20 && y < view.h + 20)
      label(x, y, directionName(azimuth), azimuth % 180 ? colors.white : colors.amber, 'bold 14px');
  }
}
