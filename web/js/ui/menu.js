// The menu: tools slide out along the top, the rest opens on a sheet of glass, and the mark flies
// across to become the button that closes it.

import { $, main } from '../lib/dom.js';
import { app } from '../state.js';
import { wake } from './calm.js';
import { aimComet } from './comet.js';
import { showTimeline } from './timeline.js';

export function showMenu(open = !app.menuOpen) {
  if (open === app.menuOpen) return;
  const sheet = $('sheet'),
    rail = $('rail'),
    menu = $('menu');
  if (open) {
    showTimeline(false);
    wake();
    aimComet();
  }
  app.menuOpen = open;
  main.classList.toggle('menuOpen', open);
  main.classList.remove('docked');
  $('veil').hidden = !open;
  sheet.inert = rail.inert = !open;
  menu.setAttribute('aria-expanded', open);
  menu.ariaLabel = open ? 'Close menu' : 'Open menu';
  // Whatever was focused in the menu is out of reach once it closes.
  const { activeElement } = document;
  if (!open && (sheet.contains(activeElement) || rail.contains(activeElement)))
    menu.focus({ preventScroll: true });
}

// These act on what is behind the menu, so it closes. The others open a panel, which closes it too.
const closers = ['game', 'explore', 'expand', 'pointMenu', 'realign'];

export function initMenu() {
  $('menu').onclick = () => showMenu();
  $('veil').onclick = () => showMenu(false);
  $('sheet').addEventListener(
    'click',
    (e) => {
      if (closers.includes(e.target.closest('button')?.id)) showMenu(false);
    },
    true,
  );
  // Measuring happens on the sky, and the other tools open panels, so any of them puts the menu away.
  $('rail').addEventListener('click', () => showMenu(false), true);
  $('top').addEventListener('focusout', (e) => {
    if (app.menuOpen && e.relatedTarget && !$('top').contains(e.relatedTarget)) showMenu(false);
  });
}
