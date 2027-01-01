// The stars, and the Moon, which the chart treats as one more star.
//
// Each has `ra` and `dec` in degrees, `magnitude` (smaller is brighter), `colorIndex` (B−V: larger is
// redder) and the `pattern` it belongs to. sky/time.js keeps `direction`, `alt` and `az` up to date.

import { patterns, starsIn } from '../data/patterns.js';
import { catalog } from '../data/star-catalog.js';
import { DEG, cos, sin } from '../lib/math.js';

export const stars = catalog.map(([id, ra, dec, magnitude, colorIndex, name]) => ({
  id,
  ra,
  dec,
  magnitude,
  colorIndex,
  name: !name || name.trim() === 'HD' ? (id < 0 ? `HYG ${-id}` : `HIP ${id}`) : name,
  cosDec: cos(dec * DEG),
  sinDec: sin(dec * DEG),
}));

// `lit` is the share of the disc in sunlight, `r` the radius it was last drawn at, in pixels.
export const moon = { id: 'moon', name: 'Moon', magnitude: -12.7, colorIndex: 0.5, lit: 1, r: 0 };

const byId = new Map([...stars, moon].map((s) => [s.id, s]));
export const star = (id) => byId.get(id);

// A star in two patterns counts as part of the first.
for (const { name, lines } of patterns) for (const id of starsIn(lines)) star(id).pattern ??= name;
