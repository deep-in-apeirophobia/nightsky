// The sky comes first. Following a phone, the controls leave once it has been turning for a moment;
// on screen, once nothing has been touched for a while. A tap brings them back.

import { canvas } from '../draw/canvas.js';
import { $, main } from '../lib/dom.js';
import { angleBetween } from '../lib/vectors.js';
import { SKY, app, motion, view } from '../state.js';
import { isTouching } from './gestures.js';

let calm = false,
  quiet = 0, // seconds without a touch
  lastForward = null;

export const isCalm = () => calm;

export function wake() {
  quiet = 0;
  if (!calm) return;
  calm = false;
  main.classList.remove('calm');
}

export function watchForCalm(dt) {
  main.classList.toggle('guiding', !!app.guide);
  const busy = app.mode !== SKY || app.tour || app.menuOpen || !$('panel').hidden || !$('timeline').hidden;
  if (busy) return wake();
  const forward = view.pose?.forward,
    turned = lastForward && forward ? angleBetween(lastForward, forward) : 0;
  lastForward = forward;
  if (calm || isTouching()) return;
  // A still hand is never quite still, so slow drift doesn't count.
  if (!motion.tracking || turned > 4 * dt) quiet += dt;
  if (quiet < (motion.tracking ? 2.5 : 6)) return;
  // Someone using the keyboard needs to see where they are.
  const focused = document.activeElement;
  if (focused !== canvas && focused?.matches(':focus-visible')) return wake();
  calm = true;
  main.classList.add('calm');
}

export function initCalm() {
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !e.buttons) wake();
  });
  document.addEventListener('keydown', wake);
  document.addEventListener('focusin', (e) => {
    if (e.target !== canvas) wake();
  });
}
