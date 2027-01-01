import { challenges } from '../data/challenges.js';
import { ctx, disc, glow, label, line, sparkle } from './canvas.js';
import { colors, cssColor, mix } from './colors.js';
import { clamp, max, min, sin } from '../lib/math.js';
import { quest, view } from '../state.js';

// The last five challenges: one light among the stars, moving as the real one would.
const LOOP = 6; // seconds

const scenes = {
  Satellite(t, height) {
    const [x, y] = crossing(t, height);
    ctx.globalAlpha = clamp((5.5 - t) * 1.3, 0, 1);
    sparkle(ctx, x, y, 3, colors.white, true);
    ctx.globalAlpha = 1;
  },
  Meteor(t, height) {
    const progress = ((t % 2.6) - 0.55) / 0.54;
    if (progress < 0 || progress >= 1.38) return;
    const at = (k) => [view.w * (0.18 + k * 0.54), height * (0.21 + k * 0.25)],
      tail = at(max(0, progress - 0.38)),
      head = at(min(1, progress)),
      streak = ctx.createLinearGradient(...tail, ...head);
    streak.addColorStop(0, 'transparent');
    streak.addColorStop(1, colors.white);
    ctx.globalAlpha = clamp((1.38 - progress) * 2.65, 0, 1);
    line(ctx, [tail, head], streak, 2);
    glow(ctx, ...head, 12, colors.white, 0.7);
    ctx.globalAlpha = 1;
  },
  Aircraft(t, height) {
    const [x, y] = crossing(t, height);
    sparkle(ctx, x, y, 2, colors.white);
    disc(ctx, x - 6, y + 3, 2.5, colors.red);
    disc(ctx, x + 6, y - 3, 2.5, cssColor('green'));
    if (t % 0.9 < 0.13) sparkle(ctx, x, y, 4.2, colors.white, true);
  },
  Star(t) {
    const flicker = sin(t * 22) * sin(t * 7) + 0.4 * sin(t * 53);
    sparkle(ctx, view.w * 0.51, view.h * 0.38, 3 + flicker, colors.white, true);
  },
  Planet(t) {
    // Three nights, four days apart.
    const night = Math.floor(t / 2),
      tint = mix(colors.white, colors.amber, 0.32);
    sparkle(ctx, view.w * 0.47 + 19 * night, view.h * 0.4 - 4 * night, 3.8, tint, true);
    const text = `Night ${1 + night * 4} · same star field`;
    label(view.w / 2, view.h * 0.25, text, colors.white, 'bold 13px');
  },
};

const crossing = (t, height) => [view.w * (0.18 + (0.65 * t) / LOOP), height * (0.44 - (0.22 * t) / LOOP)];

export function drawFilm() {
  const height = view.h <= 620 ? view.h * 0.86 : view.h;
  scenes[challenges[quest.level].light]((quest.filmTime / 1000) % LOOP, height);
}
