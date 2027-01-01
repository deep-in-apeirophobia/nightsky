// Fingers, mouse and keys on the sky.

import { challenges } from '../data/challenges.js';
import { canvas } from '../draw/canvas.js';
import { scenePoint } from '../draw/challenge.js';
import { tapTarget } from '../features/challenges.js';
import { stopMotion } from '../features/motion.js';
import { $ } from '../lib/dom.js';
import { DEG, clamp, cos, hypot, max } from '../lib/math.js';
import { chase, headedFor, resetView, zoomBy, zoomTo } from '../sky/camera.js';
import { CHALLENGE, FILM, SKY, app, motion, quest, requestDraw, view } from '../state.js';
import { wake } from './calm.js';
import { closePanel } from './panel.js';
import { tapSky, targetName } from './selection.js';

const fingers = new Map(); // where each one is, by pointer id
let drag = null, // { id, x, y, az, pitch, moved, trail }
  pinch = null; // { gap, zoom } when it began

export const isTouching = () => !!(drag || pinch);

export function endGesture() {
  drag = pinch = null;
  fingers.clear();
}

function fingerGap() {
  const [a, b] = fingers.values();
  return max(1, hypot(a[0] - b[0], a[1] - b[1]));
}

function onDown(e) {
  if (app.mode === FILM || (app.mode === CHALLENGE && drag) || fingers.size >= 2) return;
  closePanel();
  canvas.setPointerCapture(e.pointerId);
  if (app.mode === SKY) {
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) {
      pinch = { gap: fingerGap(), zoom: view.zoom };
      drag = null;
      return;
    }
  }
  view.move = null;
  const { az, pitch } = view;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, az, pitch, moved: false, trail: [] };
}

function onMove(e) {
  if (fingers.has(e.pointerId)) {
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && fingers.size === 2) return zoomTo((pinch.zoom * fingerGap()) / pinch.gap, 0.05);
  }
  if (e.pointerId !== drag?.id) return;
  if (app.mode === SKY) dragSky(e);
  else traceTargets(e);
}

// Light every target along the way, however fast the finger goes.
function traceTargets({ clientX, clientY }) {
  const dx = clientX - drag.x,
    dy = clientY - drag.y,
    distance = hypot(dx, dy);
  if (distance <= 6) return;
  drag.moved = true;
  const bounds = canvas.getBoundingClientRect(),
    steps = Math.ceil(distance / 7);
  for (let i = 0; i <= steps; i++)
    tapTarget(drag.x - bounds.left + (dx * i) / steps, drag.y - bounds.top + (dy * i) / steps, true);
  drag.x = clientX;
  drag.y = clientY;
}

function dragSky({ clientX, clientY }) {
  // A hand holding up the phone brushes the screen, so it takes a real drag to stop following.
  const threshold = motion.tracking ? 14 : 5;
  if (hypot(clientX - drag.x, clientY - drag.y) > threshold) drag.moved = true;
  if (!drag.moved) return;
  if (motion.tracking) {
    stopMotion();
    wake();
    Object.assign(drag, { x: clientX, y: clientY, az: view.az, pitch: view.pitch });
  }
  // The point under the finger stays under it. High up, a turn moves it less.
  const goal = {
    az: drag.az - (clientX - drag.x) / view.focal / DEG / max(0.42, cos(drag.pitch * DEG)),
    pitch: clamp(drag.pitch + (clientY - drag.y) / view.focal / DEG, 0, 90),
  };
  drag.trail.push({ time: performance.now(), ...goal });
  if (drag.trail.length > 12) drag.trail.shift();
  chase(goal, 0.035);
}

function onUp(e) {
  fingers.delete(e.pointerId);
  if (pinch) {
    pinch = null;
    return;
  }
  if (e.pointerId !== drag?.id) return;
  if (app.mode === CHALLENGE && drag.moved) traceTargets(e);
  if (!drag.moved) {
    const bounds = canvas.getBoundingClientRect();
    tap(e.clientX - bounds.left, e.clientY - bounds.top);
  } else if (app.mode === SKY) coast(drag.trail);
  drag = null;
}

// Let go mid-swing and the sky coasts to a stop.
function coast(trail) {
  const now = performance.now(),
    // A pause before letting go means stop here.
    held = now - (trail.at(-1)?.time ?? 0) > 90,
    recent = held ? [] : trail.filter(({ time }) => now - time < 180),
    [first, last] = [recent[0], recent.at(-1)];
  if (!last || last.time - first.time <= 12) return;
  const glide = 320 / (last.time - first.time);
  chase(
    {
      az: last.az + clamp((last.az - first.az) * glide, -130, 130),
      pitch: clamp(last.pitch + (last.pitch - first.pitch) * glide, 0, 90),
    },
    0.32,
  );
}

function tap(x, y) {
  if (app.mode === CHALLENGE) tapTarget(x, y);
  else tapSky(x, y);
}

function onWheel(e) {
  if (app.mode !== SKY) return;
  e.preventDefault();
  const pixels = e.deltaY * (e.deltaMode ? 30 : 1);
  zoomBy(Math.exp(-pixels * 0.0016), 0.11);
}

// The arrows turn and tilt the live sky, and Enter takes the star in the middle.
const skyKeys = {
  ArrowLeft: () => turnBy(-5, 0),
  ArrowRight: () => turnBy(5, 0),
  ArrowUp: () => turnBy(0, 5),
  ArrowDown: () => turnBy(0, -5),
  '+': () => zoomBy(1.25),
  '=': () => zoomBy(1.25),
  '-': () => zoomBy(0.8),
  Home: resetView,
  Enter: () => tapSky(view.w / 2, view.h / 2),
};

function turnBy(az, pitch) {
  stopMotion();
  const from = headedFor();
  chase({ az: from.az + az, pitch: clamp(from.pitch + pitch, 0, 90) }, 0.14);
}

// In a challenge, the arrows go through the targets and Enter takes one.
function onChallengeKey(e) {
  const { targets } = challenges[quest.level],
    step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
  if (step) {
    e.preventDefault();
    quest.focusIndex = (quest.focusIndex + step + targets.length) % targets.length;
    const id = targets[quest.focusIndex];
    $('announce').textContent = targetName(id) + (quest.found.has(id) ? ', lit' : ', press Enter to select');
    requestDraw();
  }
  if (e.key === 'Enter' && quest.focusIndex >= 0) tapTarget(...scenePoint(targets[quest.focusIndex]));
}

function onKey(e) {
  if (app.mode === CHALLENGE && !quest.victory) onChallengeKey(e);
  if (app.mode !== SKY || !Object.hasOwn(skyKeys, e.key)) return;
  e.preventDefault();
  skyKeys[e.key]();
}

export function initGestures() {
  canvas.onpointerdown = onDown;
  canvas.onpointermove = onMove;
  canvas.onpointerup = onUp;
  canvas.onpointercancel = endGesture;
  canvas.onkeydown = onKey;
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('blur', endGesture);
}
