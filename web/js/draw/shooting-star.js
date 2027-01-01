import { ctx, glow, line, ring, sparkle } from './canvas.js';
import { colors, mix } from './colors.js';
import { reducedMotion } from '../lib/dom.js';
import { clamp, ease, hypot } from '../lib/math.js';

const SECONDS = 2.2;

// A shooting star that shows which way to look. It crosses `path` once, `age` seconds after launch.
export function drawShootingStar(path, age) {
  if (reducedMotion || age < 0 || age > SECONDS) return;
  const at = pointAlong(path),
    // The tail keeps moving after the head lands, so the streak closes up on the target.
    tail = 0.5,
    head = ease(age / 1.5) * (1 + tail),
    steps = 36,
    gold = mix(colors.amber, colors.white, 0.45);
  for (let i = steps; i > 0; i--) {
    const from = head - (tail * i) / steps,
      to = from + tail / steps,
      near = 1 - i / steps;
    if (to <= 0 || from >= 1) continue;
    ctx.globalAlpha = near ** 1.6;
    line(ctx, [at(from), at(to)], gold, 0.6 + 3.4 * near);
  }
  if (head > 0 && head < 1) {
    ctx.globalAlpha = clamp(head * 14, 0, 1);
    glow(ctx, ...at(head), 24, colors.amber, 0.9);
    sparkle(ctx, ...at(head), 4.6, colors.white, true);
  }
  const burst = clamp((age - 0.85) / 1.2, 0, 1);
  if (burst > 0 && burst < 1) {
    ctx.globalAlpha = (1 - burst) ** 2;
    glow(ctx, ...at(1), 48, colors.amber, 0.8);
    ring(...at(1), 10 + 30 * burst, colors.amber);
  }
  ctx.globalAlpha = 1;
}

// The point a share (0–1) of the way along a path.
function pointAlong(path) {
  const lengths = path.slice(1).map(([x, y], i) => hypot(x - path[i][0], y - path[i][1])),
    total = lengths.reduce((a, b) => a + b, 0);
  return (share) => {
    let left = clamp(share, 0, 1) * total,
      i = 0;
    while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
    return path[i].map((v, axis) => v + (path[i + 1][axis] - v) * (left / (lengths[i] || 1)));
  };
}
