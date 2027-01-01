// Small charts for the lessons, drawn from the same catalog. North is up and east is left.
// web/guide/index.html has copies of them.

import { star } from '../astronomy/stars.js';
import { linesOf, starsIn } from '../data/patterns.js';
import {
  ACRUX,
  ALDEBARAN,
  ALNITAK,
  ALSEPHINA,
  ASPIDISKE,
  AVIOR,
  BETELGEUSE,
  DUBHE,
  GACRUX,
  HADAR,
  MARKEB,
  MERAK,
  MINTAKA,
  MIZAR,
  PHERKAD,
  PLEIADES,
  POLARIS,
  RIGEL,
  RIGIL_KENTAURUS,
  SIRIUS,
  SOUTH_POLE,
} from '../data/star-ids.js';
import { DEG, cos, hypot, max, min, sin } from '../lib/math.js';

const WIDTH = 340;
const ROOM = 250; // for the stars, leaving the edges for names

const figures = {
  dippers: {
    center: { ra: 196, dec: 72 },
    patterns: ['Big Dipper', 'Little Dipper'],
    title: () =>
      'The Big Dipper is larger with seven bright stars. A line from Merak through Dubhe reaches Polaris, the tip of the Little Dipper’s handle.',
    paths: [{ kind: 'go', ids: [MERAK, DUBHE, POLARIS], delay: 0.6 }],
    names: [
      [MERAK, 'Merak', 26, 17, 'gold'],
      [DUBHE, 'Dubhe', 24, 2],
      [POLARIS, 'Polaris', 0, -11, 'gold'],
      [MIZAR, 'Big Dipper', 62, 14, 'big'],
      [PHERKAD, 'Little Dipper', -8, 24, 'big'],
    ],
  },
  belt: {
    center: { ra: 85.5, dec: -1 },
    patterns: ['Orion'],
    extras: [SIRIUS, ALDEBARAN, PLEIADES],
    // Orion turns over for southern latitudes, the way people there see it.
    turnsOver: true,
    title: (isTurned) =>
      `Orion’s Belt. Two fists off the ${isTurned ? 'upper right' : 'lower left'} end is white Sirius. The other end leads to orange Aldebaran.`,
    paths: [
      { kind: 'go', ids: [MINTAKA, ALNITAK, SIRIUS], delay: 0.6 },
      { kind: 'no', ids: [ALNITAK, MINTAKA, ALDEBARAN], delay: 0.6 },
    ],
    names: [
      [SIRIUS, 'Sirius, white', 4, 20, 'gold'],
      [ALDEBARAN, 'Aldebaran, orange', -26, -13],
      [PLEIADES, 'Pleiades', -8, -12],
      [BETELGEUSE, 'Betelgeuse', -34, -8],
      [RIGEL, 'Rigel', 22, 14],
    ],
    fists: { from: ALNITAK, to: SIRIUS },
  },
  cross: {
    center: { ra: 174, dec: -68 },
    patterns: ['Southern Cross'],
    extras: [RIGIL_KENTAURUS, HADAR, AVIOR, ASPIDISKE, ALSEPHINA, MARKEB],
    title: () =>
      'The Southern Cross sits between its two Pointers and the larger, dimmer False Cross. Gacrux through Acrux leads to the south pole.',
    paths: [
      { kind: 'go', ids: [GACRUX, ACRUX, SOUTH_POLE], delay: 0.6 },
      { kind: 'no', ids: [AVIOR, MARKEB] },
      { kind: 'no', ids: [ALSEPHINA, ASPIDISKE] },
    ],
    names: [
      [GACRUX, 'Gacrux', 0, -10, 'gold'],
      [ACRUX, 'Acrux', 24, 8],
      [SOUTH_POLE, 'South pole', 0, 16, 'gold'],
      [RIGIL_KENTAURUS, 'Pointers', 8, 20],
      [AVIOR, 'False Cross', -14, 24],
    ],
  },
};

const place = (id) => (id === SOUTH_POLE ? { ra: 0, dec: -90 } : star(id));

// A flat map of the sky around `center`, as [right, down].
function flatten({ ra, dec }, center) {
  const turn = (ra - center.ra) * DEG,
    [sin0, cos0] = [sin(center.dec * DEG), cos(center.dec * DEG)],
    [sin1, cos1] = [sin(dec * DEG), cos(dec * DEG)],
    depth = 1 + sin0 * sin1 + cos0 * cos1 * cos(turn);
  return [(-cos1 * sin(turn)) / depth, (sin0 * cos1 * cos(turn) - cos0 * sin1) / depth];
}

export function drawFigure(kind, lat = 90) {
  const { center, title, paths, names, fists, turnsOver, ...figure } = figures[kind],
    isTurned = !!turnsOver && lat < 0,
    flip = isTurned ? -1 : 1,
    lines = figure.patterns.flatMap(linesOf),
    shown = [...new Set([...starsIn(lines), ...(figure.extras || [])])],
    spots = new Map(
      [...shown, ...paths.flatMap(({ ids }) => ids)].map((id) => [
        id,
        flatten(place(id), center).map((v) => v * flip),
      ]),
    ),
    // Fit the stars to the box.
    [xs, ys] = [0, 1].map((axis) => [...spots.values()].map((spot) => spot[axis])),
    [left, right, top, bottom] = [min(...xs), max(...xs), min(...ys), max(...ys)],
    scale = min(ROOM / (right - left), ROOM / (bottom - top)),
    height = Math.round((bottom - top) * scale + 62),
    at = (id) => {
      const [x, y] = spots.get(id);
      return [WIDTH / 2 + (x - (left + right) / 2) * scale, 30 + (y - top) * scale].map(
        (v) => Math.round(v * 10) / 10,
      );
    };

  const path = ({ kind, ids, delay = 0 }) =>
    `<path class="${kind}" pathLength="1" style="animation-delay:${delay}s" d="M${ids.map((id) => at(id).join(' ')).join('L')}"/>`;
  const name = ([id, text, dx, dy, style = '']) => {
    const [x, y] = at(id);
    return `<text class="${style}" x="${x + dx * flip}" y="${isTurned ? y - dy + 8 : y + dy}">${text}</text>`;
  };
  const dot = (id) => {
    const [x, y] = at(id),
      { colorIndex, magnitude } = star(id),
      r = max(1.1, 4.1 - magnitude * 0.66).toFixed(1);
    return `<circle class="${colorIndex > 1 ? 'warm' : ''}" cx="${x}" cy="${y}" r="${r}"/>`;
  };
  return `<svg class="figure" viewBox="0 0 ${WIDTH} ${height}" role="img">
    <title>${title(isTurned)}</title>
    ${lines.map((ids) => path({ kind: 'shape', ids })).join('')}
    ${paths.map(path).join('')}
    ${names.map(name).join('')}
    ${fists ? drawFists(at(fists.from), at(fists.to), flip) : ''}
    ${shown.map(dot).join('')}
  </svg>`;
}

// Two fists of ten degrees, stacked from the end of the belt toward Sirius.
function drawFists(from, to, flip) {
  const r = (hypot(to[0] - from[0], to[1] - from[1]) * 0.23).toFixed(1);
  return [0.23, 0.69]
    .map((share, i) => {
      const [x, y] = from.map((v, axis) => +(v + (to[axis] - v) * share).toFixed(1));
      return `<circle class="fist" cx="${x}" cy="${y}" r="${r}"/><text x="${x - flip * (+r + 18)}" y="${y - 6 * flip + 4}">fist ${i + 1}</text>`;
    })
    .join('');
}
