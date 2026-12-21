// The share card: a picture of the sky drawn on demand on its own canvas,
// from a snapshot the app hands over (`nightsky.sky()` in index.html). It
// never touches the app's canvas or its render loop.
//
// A card shows stars, pattern outlines, the tour stops that were found, the
// date, the Moon's phase and the wordmark. It can show the name of a place
// when the person asks for it. It never shows coordinates: the snapshot does
// not contain any.

import { moonAt, moonEquatorial, sunLongitude } from './moon.js';

export const SHAPES = {
  portrait: { width: 1200, height: 1500, unit: 1, footer: 340 },
  landscape: { width: 1600, height: 900, unit: 0.86, footer: 262 },
};

const D = Math.PI / 180,
  { sin, cos, tan, asin, atan2, acos, hypot, min, max, round } = Math,
  limit = (x, a, b) => min(b, max(a, x)),
  wrap = (x) => ((x % 360) + 360) % 360,
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit = (v) => {
    const n = hypot(...v) || 1;
    return v.map((t) => t / n);
  },
  altOf = (v) => asin(limit(v[2], -1, 1)) / D,
  heading = (v) => wrap(atan2(v[0], v[1]) / D),
  angle = (a, b) => acos(limit(dot(a, b), -1, 1)) / D,
  horizonVector = (az, alt) => [cos(alt * D) * sin(az * D), cos(alt * D) * cos(az * D), sin(alt * D)];

/** A camera looking at azimuth `az`, altitude `alt`, with the horizon level. */
export function levelAxes(az, alt) {
  const forward = horizonVector(az, alt),
    right = [cos(az * D), -sin(az * D), 0];
  return { forward, right, up: cross(right, forward) };
}

const INK = '#050914',
  PAPER = '#fffaf1',
  GOLD = '#ffce77',
  SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  SERIF = 'Georgia, "Times New Roman", serif';
const WINDS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "My location" and "Custom" are what the app calls a place it has no name for.
const NAMELESS = new Set(['', 'My location', 'Custom']);

const join = (names) => (names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1));
const named = (s) => s.name && !/^(HIP|HYG) /.test(s.name);

/** The place's name if it has one worth printing, else null. */
export const placeName = (sky) => (NAMELESS.has(sky?.place ?? '') ? null : String(sky.place));

/** The tour to share from a snapshot: one with at least one stop found, else null. */
export function sharedTour(sky) {
  const tour = sky?.tour;
  if (!tour?.stops?.some((s) => s.seen)) return null;
  // A tour left over from another place or evening no longer matches the sky.
  if (tour.place !== sky.place || Math.abs(tour.time - sky.time) > 3 * 3600000) return null;
  return tour;
}

/**
 * The facts a card and its post are written from.
 *   kind     'tour' | 'view'
 *   options  { place: boolean } whether the place name may be used
 */
export function summarise(sky, kind, { place = false, now = Date.now() } = {}) {
  const t = new Date(sky.time + (sky.zone || 0) * 3600000),
    moon = moonAt(sky.time),
    tour = kind === 'tour' ? sharedTour(sky) : null,
    seen = tour ? tour.stops.filter((s) => s.seen) : [];
  return {
    kind: tour ? 'tour' : 'view',
    time: sky.time,
    date: `${WEEKDAYS[t.getUTCDay()]} ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}`,
    clock: String(t.getUTCHours()).padStart(2, '0') + ':' + String(t.getUTCMinutes()).padStart(2, '0'),
    tonight: Math.abs(sky.time - now) < 12 * 3600000,
    place: place ? placeName(sky) : null,
    moon: { name: moon.name, lit: round(moon.illumination * 100), waxing: moon.waxing, fraction: moon.illumination },
    found: seen.map((s) => {
      const from = s.led && seen.find((other) => other.key === s.after);
      return { key: s.key, name: s.name, ...(from ? { from: from.name } : {}) };
    }),
    total: tour ? tour.total ?? tour.stops.length : 0,
    patterns: [],
    facing: '',
  };
}

const spotOf = (sky, id) => (id === -2 ? sky.pole : sky.star(id)?.e);
const starsOf = (stop) => stop.ids || (stop.trace ? [...new Set(stop.trace.flat())] : [stop.path.at(-1)]);

/**
 * Where the card's camera points and how far it zooms: `{ pose, F, cx, cy }`.
 * A tour card frames the stops that were found. A view card keeps the chart's
 * own view.
 */
export function frame(sky, summary, shape) {
  const { width, height, footer } = shape,
    room = height - footer * 0.86,
    cx = width / 2,
    cy = room / 2 + height * 0.008;
  if (summary.kind !== 'tour') return { pose: sky.pose, F: min(width * 0.47, room * 0.88) * (sky.zoom || 1), cx, cy };
  const spots = sky.tour.stops
    .filter((s) => s.seen)
    .flatMap((s) => [...starsOf(s), ...(s.led && s.path ? s.path : [])])
    .map((id) => spotOf(sky, id))
    .filter(Boolean);
  const middle = unit([0, 1, 2].map((i) => spots.reduce((sum, v) => sum + v[i], 0))),
    reach = limit(max(...spots.map((v) => angle(v, middle))), 13, 100),
    pose = levelAxes(heading(middle), limit(altOf(middle), 2, 86));
  return { pose, F: min(width * 0.41, room * 0.4) / (2 * tan((reach * D) / 2)), cx, cy };
}

const tint = (b) => (b < 0 ? '#cddcff' : b < 0.4 ? '#eef3ff' : b < 0.9 ? '#fff7e4' : b < 1.3 ? '#ffdcae' : '#ffc394');

function moonDisc(g, x, y, r, fraction, turn) {
  // Drawn with the lit limb to the right, then turned to face the Sun.
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.beginPath();
  g.arc(0, 0, r, 0, 2 * Math.PI);
  g.fillStyle = '#232c44';
  g.fill();
  g.beginPath();
  g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
  // The terminator is half an ellipse: it bulges past the middle when gibbous.
  g.ellipse(0, 0, r * Math.abs(1 - 2 * fraction), r, 0, Math.PI / 2, -Math.PI / 2, fraction < 0.5);
  g.closePath();
  g.fillStyle = '#f4efe2';
  g.fill();
  g.restore();
}

function wordmark(g, x, y, size) {
  g.font = `700 ${size}px ${SANS}`;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  g.fillStyle = PAPER;
  g.fillText('Nightsky', x, y);
  const left = x - g.measureText('Nightsky').width - size * 0.62,
    k = (size * 0.92) / 40;
  g.save();
  g.translate(left - size * 0.46, y - size * 0.5);
  g.beginPath();
  // The four-pointed star from the app's own mark.
  for (const [i, [px, py]] of [[20, 0], [23, 16], [40, 20], [23, 23], [20, 40], [17, 23], [0, 20], [17, 16]].entries())
    g[i ? 'lineTo' : 'moveTo'](px * k, py * k);
  g.closePath();
  g.fillStyle = GOLD;
  g.fill();
  g.restore();
}

function fitText(g, text, font, size, least, width) {
  for (; size > least; size -= 2) {
    g.font = font(size);
    if (g.measureText(text).width <= width) return text;
  }
  g.font = font(least);
  while (text.length > 2 && g.measureText(text).width > width) text = text.slice(0, -2).trimEnd() + '…';
  return text;
}

/** The big line on the card. */
export function headline(summary) {
  if (summary.kind === 'tour') {
    const names = summary.found.map((f) => f.name);
    return names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : join(names);
  }
  return summary.patterns.length ? join(summary.patterns.slice(0, 3)) : 'The night sky';
}
export function eyebrow(summary) {
  if (summary.kind === 'tour')
    return `${summary.tonight ? 'Tonight’s tour' : 'Sky tour'} · ${summary.found.length} of ${summary.total} found`;
  return summary.facing === 'overhead' ? 'Looking straight up' : 'Looking ' + summary.facing;
}
export const moonLine = (summary) => `${summary.moon.name} · ${summary.moon.lit}% lit`;
export const metaLine = (summary) => [summary.date, summary.clock, summary.place].filter(Boolean).join(' · ');

/**
 * Draws a card on a 2D context sized to `shape`. Fills in
 * `summary.patterns` and `summary.facing`, and returns what was drawn:
 * `{ highlighted, hops, patterns, stars, moon, horizon }`, which the alt text
 * is written from so that it describes the picture and nothing else.
 */
export function drawCard(g, sky, summary, shape) {
  const { width: W, height: H, unit: u, footer } = shape,
    { pose, F, cx, cy } = frame(sky, summary, shape),
    report = { highlighted: [], hops: [], patterns: [], stars: [], moon: false, horizon: false },
    floor = H - footer * 0.94;
  const project = (v, least = 0.12) => {
    const depth = 1 + dot(pose.forward, v);
    if (depth < least) return null;
    const f = (2 * F) / depth;
    return [cx + dot(pose.right, v) * f, cy - dot(pose.up, v) * f];
  };
  const inside = (p, pad = 0) => !!p && p[0] > pad && p[0] < W - pad && p[1] > pad && p[1] < floor - pad;

  summary.facing = altOf(pose.forward) > 68 ? 'overhead' : WINDS[round(heading(pose.forward) / 45) % 8];

  // Sky.
  const night = g.createLinearGradient(0, 0, 0, H);
  night.addColorStop(0, '#03060f');
  night.addColorStop(0.5, '#081226');
  night.addColorStop(1, '#14234a');
  g.fillStyle = night;
  g.fillRect(0, 0, W, H);

  // Stars. Fainter ones are smaller and dimmer; the brightest get a soft halo.
  const grow = u * limit(Math.sqrt(F / (W * 0.47)), 0.85, 1.5),
    faintest = min(sky.mag ?? 6.2, 6.2);
  for (const s of sky.stars) {
    if (s.m > faintest || !s.e || s.e[2] < 0) continue;
    const p = project(s.e);
    if (!p || p[0] < -8 || p[0] > W + 8 || p[1] < -8 || p[1] > H + 8) continue;
    const r = grow * (0.62 + 5 * Math.pow(0.74, s.m + 1.5)),
      col = tint(s.b);
    if (s.m < 2.2) {
      const halo = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 5.5);
      halo.addColorStop(0, 'rgba(190,210,255,.34)');
      halo.addColorStop(1, 'rgba(190,210,255,0)');
      g.fillStyle = halo;
      g.beginPath();
      g.arc(p[0], p[1], r * 5.5, 0, 2 * Math.PI);
      g.fill();
    }
    g.globalAlpha = limit(1.2 - s.m * 0.13, 0.38, 1);
    g.fillStyle = col;
    g.beginPath();
    g.arc(p[0], p[1], r, 0, 2 * Math.PI);
    g.fill();
  }
  g.globalAlpha = 1;

  const path = (ids) => ids.map((id) => spotOf(sky, id)).map((v) => v && project(v));
  const stroke = (points, style, width, dash = []) => {
    if (points.some((p) => !p)) return;
    g.beginPath();
    points.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1]));
    g.strokeStyle = style;
    g.lineWidth = width;
    g.lineJoin = g.lineCap = 'round';
    g.setLineDash(dash);
    g.stroke();
    g.setLineDash([]);
  };

  // Pattern outlines, only for patterns wholly above the horizon.
  const labels = [];
  for (const [name, ...parts] of sky.patterns) {
    const spots = [...new Set(parts.flat())].map((id) => spotOf(sky, id));
    if (spots.some((v) => !v || v[2] < 0.02)) continue;
    for (const part of parts) stroke(path(part), 'rgba(190,208,255,.26)', 1.6 * u);
    const points = spots.map((v) => project(v));
    if (!points.every((p) => inside(p, 6))) continue;
    report.patterns.push(name);
    labels.push({ text: name, points, weight: 1 });
  }
  summary.patterns = report.patterns;

  // The tour: what was found is drawn in gold, in the order it was found.
  const marks = [];
  if (summary.kind === 'tour') {
    let n = 0;
    for (const stop of sky.tour.stops) {
      if (!stop.seen) continue;
      n++;
      const points = starsOf(stop)
        .map((id) => spotOf(sky, id))
        .filter(Boolean)
        .map((v) => project(v));
      if (stop.trace) for (const part of stop.trace) stroke(path(part), 'rgba(255,206,119,.9)', 2.6 * u);
      if (stop.led && stop.path) {
        const hop = path(stop.path);
        if (hop.every(Boolean)) {
          // Stop short of the star so the line points at it without covering it.
          const [a, b] = [hop.at(-2), hop.at(-1)],
            gap = 26 * u,
            len = hypot(b[0] - a[0], b[1] - a[1]) || 1,
            tip = [b[0] - ((b[0] - a[0]) / len) * gap, b[1] - ((b[1] - a[1]) / len) * gap];
          stroke([...hop.slice(0, -1), tip], 'rgba(255,206,119,.8)', 2.2 * u, [3 * u, 11 * u]);
          const turn = atan2(b[1] - a[1], b[0] - a[0]);
          g.beginPath();
          for (const side of [-1, 1]) {
            g.moveTo(tip[0], tip[1]);
            g.lineTo(tip[0] - cos(turn + side * 0.45) * 15 * u, tip[1] - sin(turn + side * 0.45) * 15 * u);
          }
          g.strokeStyle = GOLD;
          g.lineWidth = 2.4 * u;
          g.stroke();
          const from = sky.tour.stops.find((s) => s.key === stop.after);
          if (from?.seen && inside(b)) report.hops.push([from.name, stop.name]);
        }
      }
      if (!stop.trace && points[0]) {
        g.beginPath();
        g.arc(points[0][0], points[0][1], 17 * u, 0, 2 * Math.PI);
        g.strokeStyle = GOLD;
        g.lineWidth = 2.2 * u;
        g.stroke();
      }
      if (points.length && points.every((p) => inside(p))) report.highlighted.push(stop.name);
      marks.push({ text: stop.name, points, n, weight: 3 });
    }
  }

  // The Moon, where it is in the sky, lit on the side that faces the Sun.
  const moonAtSky = (() => {
    const m = moonEquatorial(sky.time),
      lon = sunLongitude(sky.time) * D,
      tilt = 23.439 * D,
      here = sky.at(m.ra * 15, m.dec),
      sun = sky.at(atan2(cos(tilt) * sin(lon), cos(lon)) / D, asin(sin(tilt) * sin(lon)) / D),
      p = here[2] > 0.02 && project(here),
      toward = project(unit(here.map((t, i) => t + 0.08 * (sun[i] - t))));
    return p && toward && inside(p, 30 * u) ? { p, turn: atan2(toward[1] - p[1], toward[0] - p[0]) } : null;
  })();
  if (moonAtSky) {
    const r = 19 * u,
      [x, y] = moonAtSky.p,
      halo = g.createRadialGradient(x, y, r, x, y, r * 4.5);
    halo.addColorStop(0, `rgba(240,236,220,${0.1 + 0.2 * summary.moon.fraction})`);
    halo.addColorStop(1, 'rgba(240,236,220,0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(x, y, r * 4.5, 0, 2 * Math.PI);
    g.fill();
    moonDisc(g, x, y, r, summary.moon.fraction, moonAtSky.turn);
    report.moon = true;
    marks.push({ text: 'Moon', points: [[x, y]], weight: 2, clear: r + 8 * u });
  }

  // The ground: everything below the horizon, with the compass points on it.
  // Looking well up, the horizon is a closed ring and the ground is all that
  // lies outside it. Looking level, it is a line across the card.
  const ringed = altOf(pose.forward) > 12,
    edge = [];
  for (let t = ringed ? -180 : -150; t <= (ringed ? 180 : 150); t += 2) {
    const p = project(horizonVector(heading(pose.forward) + t, 0), 0.01);
    if (p) edge.push(p);
  }
  if (edge.length > 2 && edge.some((p) => p[1] < H && p[0] > 0 && p[0] < W)) {
    report.horizon = edge.some((p) => inside(p));
    const ground = g.createLinearGradient(0, limit(min(...edge.map((p) => p[1])), 0, H), 0, H);
    ground.addColorStop(0, '#0a1020');
    ground.addColorStop(1, '#03050b');
    g.beginPath();
    if (ringed) g.rect(-50, -50, W + 100, H + 100);
    else g.moveTo(min(-50, edge[0][0]), H + 50);
    edge.forEach((p, i) => g[i || !ringed ? 'lineTo' : 'moveTo'](p[0], p[1]));
    if (!ringed) g.lineTo(max(W + 50, edge.at(-1)[0]), H + 50);
    g.closePath();
    g.fillStyle = ground;
    g.fill('evenodd');
    stroke(edge, 'rgba(160,185,255,.22)', 1.5 * u);
    g.font = `600 ${round(20 * u)}px ${SANS}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,250,241,.5)';
    for (let a = 0; a < 360; a += 45) {
      // Each letter sits just outside the horizon, on the ground side.
      const p = project(horizonVector(a, 0)),
        below = project(horizonVector(a, -2));
      if (!p || !below) continue;
      const away = hypot(below[0] - p[0], below[1] - p[1]) || 1,
        at = [p[0] + ((below[0] - p[0]) / away) * 26 * u, p[1] + ((below[1] - p[1]) / away) * 26 * u];
      if (inside(at, 22 * u)) g.fillText(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][a / 45], at[0], at[1]);
    }
  }

  // Names. The tour's come first and take the best places; the rest fit around them.
  const bright = sky.stars
    .filter((s) => s.m < 1.3 && named(s) && s.e && s.e[2] > 0.03)
    .sort((a, b) => a.m - b.m)
    .slice(0, 9)
    .map((s) => ({ text: s.name, points: [project(s.e)], weight: 0, star: true }));
  const taken = [];
  for (const item of [...marks, ...labels, ...bright].sort((a, b) => b.weight - a.weight)) {
    const points = item.points.filter(Boolean);
    if (!points.length || !points.every((p) => inside(p))) continue;
    const marked = marks.some((m) => m !== item && m.text === item.text);
    if (marked) continue;
    const size = round((item.weight === 3 ? 27 : item.weight ? 22 : 19) * u),
      font = `${item.weight === 3 ? 650 : 500} ${size}px ${SANS}`;
    g.font = font;
    const badge = item.n ? size * 1.25 : 0,
      w = g.measureText(item.text).width + badge,
      xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]),
      mid = [(min(...xs) + max(...xs)) / 2, (min(...ys) + max(...ys)) / 2],
      clear = item.clear ?? (points.length > 1 ? 20 * u : item.n ? 30 * u : 22 * u),
      spots = [
        [mid[0] - w / 2, max(...ys) + clear + size * 0.5],
        [mid[0] - w / 2, min(...ys) - clear - size * 0.5],
        [max(...xs) + clear, mid[1]],
        [min(...xs) - clear - w, mid[1]],
      ];
    const spot = spots
      .map(([x, y]) => [limit(x, 24 * u, W - 24 * u - w), y])
      .find(([x, y]) => {
        const box = [x - 6, y - size * 0.7, x + w + 6, y + size * 0.7];
        return box[1] > 16 * u && box[3] < floor && !taken.some((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1]);
      });
    if (!spot) continue;
    taken.push([spot[0] - 6, spot[1] - size * 0.7, spot[0] + w + 6, spot[1] + size * 0.7]);
    if (item.star) report.stars.push(item.text);
    g.textBaseline = 'middle';
    if (item.n) {
      g.beginPath();
      g.arc(spot[0] + size * 0.5, spot[1], size * 0.52, 0, 2 * Math.PI);
      g.fillStyle = GOLD;
      g.fill();
      g.font = `700 ${round(size * 0.66)}px ${SANS}`;
      g.textAlign = 'center';
      g.fillStyle = INK;
      g.fillText(String(item.n), spot[0] + size * 0.5, spot[1] + size * 0.04);
      g.font = font;
    }
    g.textAlign = 'left';
    g.lineWidth = 5 * u;
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(4,8,18,.78)';
    g.strokeText(item.text, spot[0] + badge, spot[1]);
    g.fillStyle = item.weight === 3 ? PAPER : item.weight ? 'rgba(214,224,255,.82)' : 'rgba(255,250,241,.66)';
    g.fillText(item.text, spot[0] + badge, spot[1]);
  }

  // Footer: what, when, the Moon, and whose card this is.
  const shade = g.createLinearGradient(0, H - footer * 1.06, 0, H);
  shade.addColorStop(0, 'rgba(4,7,15,0)');
  shade.addColorStop(0.3, 'rgba(4,7,15,.86)');
  shade.addColorStop(1, 'rgba(4,7,15,.97)');
  g.fillStyle = shade;
  g.fillRect(0, H - footer * 1.06, W, footer * 1.06);
  const pad = round(64 * u),
    base = H - round(58 * u),
    rule = base - round(46 * u),
    metaY = rule - round(40 * u),
    headY = metaY - round(62 * u),
    browY = headY - round(60 * u);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.font = `650 ${round(21 * u)}px ${SANS}`;
  if ('letterSpacing' in g) g.letterSpacing = round(3 * u) + 'px';
  g.fillStyle = GOLD;
  g.fillText(eyebrow(summary).toUpperCase(), pad, browY);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.fillStyle = PAPER;
  g.fillText(fitText(g, headline(summary), (size) => `italic 500 ${size}px ${SERIF}`, round(62 * u), round(36 * u), W - pad * 2), pad, headY);
  g.font = `450 ${round(25 * u)}px ${SANS}`;
  g.fillStyle = 'rgba(255,250,241,.76)';
  g.fillText(metaLine(summary), pad, metaY);
  g.fillStyle = 'rgba(255,250,241,.16)';
  g.fillRect(pad, rule, W - pad * 2, max(1, round(1.5 * u)));
  const r = round(14 * u);
  // Seen from the southern hemisphere the Moon is the other way up.
  moonDisc(g, pad + r, base, r, summary.moon.fraction, (summary.moon.waxing ? 0 : Math.PI) + (sky.south ? Math.PI : 0));
  g.font = `500 ${round(24 * u)}px ${SANS}`;
  g.textAlign = 'left';
  g.fillStyle = 'rgba(255,250,241,.86)';
  g.fillText(moonLine(summary), pad + r * 2 + round(14 * u), base);
  wordmark(g, W - pad, base, round(31 * u));
  return report;
}

/**
 * A description of a drawn card for people who cannot see it. Written only
 * from the summary and what drawCard() reported, so it says what is there.
 */
export function describe(summary, report) {
  const when = `${summary.date} at ${summary.clock}`,
    where = summary.place ? ` from ${summary.place}` : '',
    looking = summary.facing === 'overhead' ? 'looking straight up' : 'looking ' + summary.facing,
    out = [`A star chart from Nightsky: the sky on ${when}${where}, ${looking}.`];
  if (summary.kind === 'tour') {
    const shown = report.highlighted;
    if (shown.length) out.push(`Highlighted in gold from a sky tour: ${join(shown)}.`);
    for (const [from, to] of report.hops) out.push(`A dotted arrow leads from ${from} to ${to}.`);
  }
  const outlined = report.patterns.filter((name) => !report.highlighted.includes(name));
  if (outlined.length) out.push(`${summary.kind === 'tour' ? 'Also outlined' : 'Outlined'}: ${join(outlined)}.`);
  const stars = report.stars.filter((name) => !report.highlighted.includes(name));
  if (stars.length) out.push(`Bright stars named: ${join(stars)}.`);
  if (report.moon) out.push(`The Moon is shown, a ${summary.moon.name.toLowerCase()}.`);
  if (report.horizon) out.push('The horizon runs along the bottom.');
  out.push(`Caption: “${eyebrow(summary)}. ${headline(summary)}. ${moonLine(summary)}.”`);
  return out.join(' ');
}

/** Draws a card on a new canvas. Resolves nothing; returns { canvas, summary, report, alt }. Browser only. */
export function renderCard(sky, kind, shapeName = 'portrait', options = {}) {
  const shape = SHAPES[shapeName] || SHAPES.portrait,
    canvas = Object.assign(document.createElement('canvas'), { width: shape.width, height: shape.height }),
    summary = summarise(sky, kind, options),
    report = drawCard(canvas.getContext('2d', { alpha: false }), sky, summary, shape);
  return { canvas, summary, report, alt: describe(summary, report) };
}
