// Angles are in degrees throughout the app. Multiply by DEG for the functions of Math.

export const { sin, cos, asin, atan2, acos, hypot, min, max, abs } = Math;
export const DEG = Math.PI / 180;

export const clamp = (x, low, high) => min(high, max(low, x));
// Any angle as 0–360°, and the turn it stands for as −180–180°.
export const wrap = (angle) => ((angle % 360) + 360) % 360;
export const signedAngle = (angle) => wrap(angle + 180) - 180;

// Slow away, slow in, for `t` from 0 to 1.
export function ease(t) {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (6 * x - 15) + 10);
}
// The share of a gap to close in `dt` seconds, so that it shrinks smoothly at any frame rate.
export const catchUp = (dt, tau) => 1 - Math.exp(-dt / tau);

// The same numbers each time, so painted scenery doesn't change between visits.
export function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
