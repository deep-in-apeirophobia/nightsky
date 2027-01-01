import { moon } from '../astronomy/stars.js';
import { ctx, disc, glow } from './canvas.js';
import { colors, mix } from './colors.js';
import { DEG, atan2, cos, hypot, max, sin } from '../lib/math.js';
import { dot, unit } from '../lib/vectors.js';
import { project } from '../sky/projection.js';
import { view } from '../state.js';

// The disc is drawn at least 18 px across so the phase reads at any zoom. Its bright limb
// faces the Sun along the sky, and the dark part dims the stars behind it.
//
// Returns where it is drawn, and sets `moon.r` to its radius there, or 0 when it isn't drawn.
export function drawMoon() {
  moon.r = 0;
  const { direction } = moon;
  if (moon.alt < -2 || 1 + dot(view.pose.forward, direction) < 0.3) return;
  const [x, y] = project(direction),
    edge = project(brightLimb()),
    r = max(9, hypot(edge[0] - x, edge[1] - y)),
    margin = r * 6;
  if (x < -margin || x > view.w + margin || y < -margin || y > view.h + margin) return;
  moon.r = r;
  const light = mix(colors.white, colors.amber, 0.16);
  glow(ctx, x, y, r * 7, light, 0.05 + 0.25 * moon.lit);
  glow(ctx, x, y, r * 2, light, 0.1 + 0.3 * moon.lit);
  // Earthshine keeps the unlit part faintly visible on a dark sky, and lets twilight through.
  ctx.globalAlpha = 0.55;
  disc(ctx, x, y, r, mix(mix(colors.black, colors.blue, 0.3), colors.white, 0.06));
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = light;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(x, y, r - 0.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (moon.lit > 0.005) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(atan2(edge[1] - y, edge[0] - x));
    fillLitPart(r, light);
    ctx.restore();
  }
  return [x, y];
}

// The point on the Moon's edge that is nearest the Sun.
function brightLimb() {
  const { direction, sun, size } = moon,
    // The part of `v` across the line of sight.
    across = (v) => v.map((part, i) => part - dot(v, direction) * direction[i]),
    side = [across(sun), across([0, 0, 1]), [0, 1, 0]].find((v) => hypot(...v) >= 1e-6),
    toSun = unit(side),
    angle = size * DEG;
  return direction.map((part, i) => part * cos(angle) + toSun[i] * sin(angle));
}

// Half a circle toward the Sun, and an ellipse that adds to it past half Moon and cuts into it before.
function fillLitPart(r, light) {
  const bulge = r * (2 * moon.lit - 1),
    right = Math.PI / 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, -right, right);
  if (bulge > 0) ctx.ellipse(0, 0, bulge, r, 0, right, 3 * right);
  else ctx.ellipse(0, 0, max(0.01, -bulge), r, 0, right, -right, true);
  const shade = ctx.createRadialGradient(r * 0.35, -r * 0.2, 0, 0, 0, r);
  shade.addColorStop(0, light);
  shade.addColorStop(1, mix(light, colors.black, 0.18));
  ctx.fillStyle = shade;
  ctx.fill();
}
