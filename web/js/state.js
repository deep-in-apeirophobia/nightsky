// Everything that changes while the app runs and that more than one file needs.
// What only one file needs stays in that file.

// What the screen shows.
export const SKY = 'sky'; // the live sky
export const CHALLENGE = 'challenge'; // stars to find in a still scene
export const FILM = 'film'; // a moving light to name

export const app = {
  mode: CHALLENGE,
  menuOpen: false,
  selected: [], // one star, or up to two while measuring
  measuring: false,
  inView: [], // the stars of the last frame that can be tapped, as { s, x, y }
  tour: null, // the running tour (features/tour.js)
  guide: null, // the star the phone is leading to (features/guide.js)
  aimed: null, // the star in the circle while the view follows a phone
  // What to go on with once there is a place or a sensor reading: { from: stop } and a star.
  tourPending: null,
  guidePending: null,
};

// What the chart shows and how.
export const options = {
  names: true,
  lines: true,
  grid: false,
  faintest: 6.2, // the magnitude of the faintest stars shown
  red: false,
  sound: false,
};

// Where and when the chart is for.
export const chart = {
  place: null, // { name, lat, lon, zone }
  time: 0,
  live: false, // following the clock
  sweep: null, // on the way to another time (sky/clock.js)
  spin: 0, // degrees the sky is turned away from where it belongs, during a sweep
};

// The camera and the screen.
export const view = {
  w: 0,
  h: 0,
  scale: 1, // device pixels to a CSS pixel
  az: 0,
  pitch: 0,
  zoom: 1,
  home: [0, 0], // where "reset" returns to, as [az, pitch]
  pose: null, // where the camera really points, as axes (lib/orientation.js). It can lean with a phone
  move: null, // on the way to another view (sky/camera.js)
  settling: false, // levelling out after following a phone
  pace: 0, // how fast it turns, in pixels a second
  focal: 0, // pixels to a radian at the centre
  cy: 0, // the height of the centre on screen
  // Each of these eases toward its goal: the top of the controls, the middle of the sky above them,
  // and how tall the hills stand.
  deck: 0,
  deckY: 0,
  skyY: 0,
  relief: 1.6,
};

// The phone's sensors, when the view follows them (sky/sensor.js).
export const motion = {
  tracking: false,
  aligning: false, // asking where north is
  latest: null, // the last reading, as { alpha, beta, gamma }
  source: '', // what it is measured from: 'absolute' or 'webkit' for a compass, 'relative' for none
  northCorrection: 0, // degrees set by hand
};

// The challenge being played.
export const quest = {
  level: 0,
  found: new Set(),
  foundAt: new Map(), // when each was found, on the clock of `frame.time`
  won: new Set(), // challenges completed, ever
  victory: false,
  finished: false, // past the last one
  hint: false,
  hintAt: null,
  hintRoute: [],
  focusIndex: -1, // the target chosen with the arrow keys
  message: '',
  messageUntil: 0,
  timer: 0, // on to the next challenge
  filmTime: 0,
  filmStart: 0,
};

// The frame being drawn. Times are in milliseconds since the page opened.
export const frame = { time: 0, lastPaint: 0, dirty: true, restless: false };

// Ask for a new frame. The loop in draw/render.js draws it.
export function requestDraw() {
  frame.dirty = true;
}
