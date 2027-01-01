// The sheet that slides over the sky. There is one, and opening it again replaces what it shows.

import { $, button, main, reducedMotion } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { app } from '../state.js';
import { showMenu } from './menu.js';

let openedFrom, // gets the focus back
  onClose;

// `whenClosed` runs when it closes, unless another panel has taken its place.
export function openPanel(title, body, { whenClosed } = {}) {
  const panel = $('panel'),
    shade = $('shade');
  onClose = whenClosed;
  if (panel.hidden) {
    // The menu closes behind it, and its button stays.
    openedFrom = $('top').contains(document.activeElement) ? $('menu') : document.activeElement;
    showMenu(false);
    for (const child of main.children) if (child !== panel && child !== shade) child.inert = true;
  }
  document.querySelector('.leaving')?.remove();
  shade.hidden = false;
  panel.className = '';
  panel.innerHTML = `
    <div class="row spread">
      <h2 id="panelTitle">${title}</h2>
      ${button('close', icon('close'), 'square', 'Close panel')}
    </div>
    ${body}`;
  panel.hidden = false;
  panel.scrollTop = 0;
  $('close').onclick = dismissPanel;
  $('close').focus({ preventScroll: true });
}

// Closed by hand, which also drops a tour or guide that was waiting for a place or sensor.
export function dismissPanel() {
  app.tourPending = app.guidePending = null;
  closePanel();
}

export function closePanel() {
  const panel = $('panel');
  if (panel.hidden) return;
  onClose?.();
  if (!reducedMotion) slideAway(panel);
  panel.hidden = true;
  panel.replaceChildren();
  $('shade').classList.remove('clear');
  $('shade').hidden = true;
  for (const child of main.children) child.inert = false;
  if (openedFrom?.isConnected && openedFrom !== document.body) openedFrom.focus({ preventScroll: true });
}

// A copy does the sliding, so the panel itself is free at once.
function slideAway(panel) {
  const copy = panel.cloneNode(true);
  copy.classList.add('leaving');
  copy.inert = true;
  copy.ariaHidden = true;
  main.append(copy);
  copy.scrollTop = panel.scrollTop;
  // It keeps its own id, which styles need. The live panel stays first in the document.
  for (const el of copy.querySelectorAll('[id]')) el.removeAttribute('id');
  const slide = copy.animate([{}, { opacity: 0, translate: '0 36px' }], { duration: 260, easing: 'ease-in' });
  slide.onfinish = () => copy.remove();
  setTimeout(() => copy.remove(), 600);
}

// Tab goes round inside the panel.
function keepFocusInside(e) {
  if (e.key !== 'Tab') return;
  const items = [...$('panel').querySelectorAll('button:not(:disabled),input,select,summary,a[href]')].filter(
      (el) => el.tabIndex >= 0 && el.getClientRects().length,
    ),
    [first, last] = [items[0], items.at(-1)],
    [edge, next] = e.shiftKey ? [first, last] : [last, first];
  if (document.activeElement !== edge) return;
  e.preventDefault();
  next.focus();
}

export function initPanel() {
  $('panel').addEventListener('keydown', keepFocusInside);
  $('shade').onclick = dismissPanel;
}
