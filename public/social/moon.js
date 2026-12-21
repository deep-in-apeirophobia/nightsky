// Low-precision Moon and Sun positions, after the Astronomical Almanac's
// truncated series. Good to about 0.3° in longitude, which puts new and full
// moon within an hour or so and the lit fraction within a percent or two.
// No imports and no browser APIs, so it also runs in Node.

const D = Math.PI / 180;
const turn = (deg) => ((deg % 360) + 360) % 360;
const sin = (deg) => Math.sin(deg * D);
const cos = (deg) => Math.cos(deg * D);

export const SYNODIC_MONTH = 29.530588853;
export const PHASE_NAMES = [
  'New Moon',
  'Waxing Crescent',
  'First Quarter',
  'Waxing Gibbous',
  'Full Moon',
  'Waning Gibbous',
  'Last Quarter',
  'Waning Crescent',
];

const ms = (time) => (time instanceof Date ? time.getTime() : Number(time));
// Days since J2000.0 (2000-01-01 12:00 TT, taken as UTC here).
const days = (time) => ms(time) / 86400000 - 10957.5;

/** Ecliptic longitude of the Sun, in degrees. */
export function sunLongitude(time) {
  const n = days(time),
    g = 357.528 + 0.9856003 * n;
  return turn(280.46 + 0.9856474 * n + 1.915 * sin(g) + 0.02 * sin(2 * g));
}

/** Ecliptic longitude and latitude of the Moon, in degrees. */
export function moonEcliptic(time) {
  const T = days(time) / 36525;
  const lon =
    218.32 +
    481267.881 * T +
    6.29 * sin(135.0 + 477198.87 * T) -
    1.27 * sin(259.3 - 413335.36 * T) +
    0.66 * sin(235.7 + 890534.22 * T) +
    0.21 * sin(269.9 + 954397.74 * T) -
    0.19 * sin(357.5 + 35999.05 * T) -
    0.11 * sin(186.5 + 966404.03 * T);
  const lat =
    5.13 * sin(93.3 + 483202.02 * T) +
    0.28 * sin(228.2 + 960400.89 * T) -
    0.28 * sin(318.3 + 6003.15 * T) -
    0.17 * sin(217.6 - 407332.21 * T);
  return { lon: turn(lon), lat };
}

/** Right ascension (hours) and declination (degrees) of the Moon, geocentric. */
export function moonEquatorial(time) {
  const { lon, lat } = moonEcliptic(time),
    tilt = 23.439 - 0.0000004 * days(time);
  const x = cos(lat) * cos(lon),
    y = cos(tilt) * cos(lat) * sin(lon) - sin(tilt) * sin(lat),
    z = sin(tilt) * cos(lat) * sin(lon) + cos(tilt) * sin(lat);
  return { ra: turn(Math.atan2(y, x) / D) / 15, dec: Math.asin(z) / D };
}

/**
 * The Moon's phase at a time (Date or epoch milliseconds).
 *
 * angle         0–360°, how far the Moon leads the Sun: 0 new, 90 first
 *               quarter, 180 full, 270 last quarter
 * illumination  lit fraction of the disc, 0–1
 * index, name   one of the eight PHASE_NAMES; the four principal phases own
 *               the 45° centred on them
 * waxing        true from new to full
 * age           days since new moon, by mean motion
 */
export function moonAt(time = Date.now()) {
  const moon = moonEcliptic(time),
    angle = turn(moon.lon - sunLongitude(time)),
    // The Sun is far enough away that the phase angle is 180° minus the elongation.
    illumination = (1 - cos(moon.lat) * cos(angle)) / 2,
    index = Math.floor(turn(angle + 22.5) / 45); // phaseIndex(), below
  return {
    angle,
    illumination,
    index,
    name: PHASE_NAMES[index],
    waxing: angle < 180,
    age: (angle / 360) * SYNODIC_MONTH,
  };
}

/**
 * The compact, integer-only form stored with activity events and synced
 * records (atproto records cannot hold floats).
 */
export function moonStamp(time = Date.now()) {
  const moon = moonAt(time);
  return { phase: Math.round(moon.angle) % 360, lit: Math.round(moon.illumination * 100), name: moon.name };
}

/**
 * The next time after `time` that the Moon reaches a phase angle
 * (0 new, 90 first quarter, 180 full, 270 last quarter). Returns a Date.
 */
export function nextPhase(time = Date.now(), angle = 180) {
  const start = ms(time),
    behind = (at) => turn(angle - moonAt(at).angle),
    day = 86400000;
  // Jump by mean motion until just short of the target, then bisect.
  let low = start + Math.max(0, (behind(start) / 360) * SYNODIC_MONTH - 1.5) * day;
  if (behind(low) > 180) low = start;
  let high = low + 3 * day;
  while (behind(high) < 180) high += day;
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (behind(middle) < 180) low = middle;
    else high = middle;
  }
  return new Date(Math.round(high / 1000) * 1000);
}

// ---- Where the Moon is in someone's sky ----

/** The index (0–7) into PHASE_NAMES for a phase angle in degrees. */
export const phaseIndex = (angle) => Math.floor(turn(angle + 22.5) / 45);

/** Right ascension (hours) and declination (degrees) of the Sun. */
export function sunEquatorial(time) {
  const lon = sunLongitude(time),
    tilt = 23.439 - 0.0000004 * days(time);
  return { ra: turn(Math.atan2(cos(tilt) * sin(lon), cos(lon)) / D) / 15, dec: Math.asin(sin(tilt) * sin(lon)) / D };
}

/** The Moon's equatorial horizontal parallax in degrees: how far it shifts between the Earth's centre and its rim. */
export function moonParallax(time) {
  const T = days(time) / 36525;
  return (
    0.9508 +
    0.0518 * cos(135.0 + 477198.87 * T) +
    0.0095 * cos(259.3 - 413335.36 * T) +
    0.0078 * cos(235.7 + 890534.22 * T) +
    0.0028 * cos(269.9 + 954397.74 * T)
  );
}

// East, north, up for a point on the celestial sphere, seen from lat/lon.
function horizonVector(time, { ra, dec }, lat, lon) {
  const hour = 280.46061837 + 360.98564736629 * days(time) + lon - ra * 15;
  return [
    -cos(dec) * sin(hour),
    cos(lat) * sin(dec) - sin(lat) * cos(dec) * cos(hour),
    sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(hour),
  ];
}
const altAz = ([e, n, u]) => ({ alt: Math.asin(Math.max(-1, Math.min(1, u))) / D, az: turn(Math.atan2(e, n) / D) });

/**
 * The Moon as seen from a place (degrees, east positive), without refraction.
 *
 * alt, az   where it is: degrees above the horizon and clockwise from north.
 *           The Moon is close enough that standing on the Earth's surface
 *           instead of at its centre lowers it by up to a degree; that is
 *           allowed for.
 * sun       { alt, az } of the Sun, which is the way the lit edge faces.
 * angle, illumination, index, name, waxing, age   as moonAt().
 */
export function moonView(time, lat, lon) {
  const v = horizonVector(time, moonEquatorial(time), lat, lon),
    reach = sin(moonParallax(time)),
    // Step from the Earth's centre to the observer, one Earth radius up.
    seen = [v[0], v[1], v[2] - reach],
    length = Math.hypot(...seen);
  return {
    ...moonAt(time),
    ...altAz(seen.map((x) => x / length)),
    sun: altAz(horizonVector(time, sunEquatorial(time), lat, lon)),
  };
}
