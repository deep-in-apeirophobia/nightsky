// The text over a challenge: what to find, how far along it is, and what was found.

import { challenges, lightNames } from '../data/challenges.js';
import { loadChallenge, nameLight } from './challenges.js';
import { openSky } from './mode.js';
import { $, button, reducedMotion } from '../lib/dom.js';
import { FILM, app, quest } from '../state.js';

const WATCH = 'Watch the light against the background stars. Pick the best match.';

export function showMission() {
  const { level, victory, finished, hint } = quest,
    isFilm = app.mode === FILM,
    box = $('mission'),
    scene = [app.mode, level, victory, finished].join(),
    choosing = isFilm && !victory,
    focused = document.activeElement?.id;
  $('hint').hidden = victory || finished || (isFilm && hint);
  $('skyList').hidden = isFilm || victory;
  $('aim').hidden = isFilm || finished;
  $('pointMenu').hidden = !$('aim').hidden;
  // It slides in when the scene changes, but not for a new message.
  box.classList.toggle('enter', box.dataset.scene !== scene);
  box.classList.toggle('hero', level === 0 && !victory);
  box.classList.toggle('choices', choosing);
  box.dataset.scene = scene;
  const {
    eyebrow,
    title,
    text,
    extras = '',
  } = finished ? finale() : victory ? discovery() : isFilm ? question() : starTask();
  box.innerHTML = `<div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p>${text}</p>${extras}`;
  if (finished) {
    $('again').onclick = () => loadChallenge(0);
    $('openMap').onclick = openSky;
  } else if (choosing) {
    for (const name of lightNames) $(`pick${name}`).onclick = () => nameLight(name);
    if (focused?.startsWith('pick')) $(focused)?.focus({ preventScroll: true });
  }
}

const row = (...buttons) => `<div class="row">${buttons.join('')}</div>`;

// One dash for each star, when there is more than one to find.
function meter({ targets }) {
  if (!targets || targets.length < 2) return '';
  const dashes = targets.map((id) => `<i class="${quest.found.has(id) ? 'on' : ''}"></i>`);
  return `<div id="meter">${dashes.join('')}<span>${quest.found.size} / ${targets.length}</span></div>`;
}

function starTask() {
  const challenge = challenges[quest.level],
    { kind, name, task, taskWithMouse, hint } = challenge,
    hasMouse = !matchMedia('(pointer:coarse)').matches;
  return {
    eyebrow: kind,
    title: name,
    text: quest.hint ? hint : quest.message || (hasMouse && taskWithMouse) || task,
    extras: meter(challenge),
  };
}

function question() {
  const { hint } = challenges[quest.level];
  let text = quest.message || `${WATCH}<span class="sr"> ${hint}</span>`;
  // Without movement there is nothing to watch, so the hint describes it.
  if (quest.hint || reducedMotion) text = hint;
  return {
    eyebrow: 'Skywatch  ·  Simulation',
    title: 'What’s that light?',
    text,
    extras: row(...lightNames.map((name) => button(`pick${name}`, name))),
  };
}

function discovery() {
  const challenge = challenges[quest.level];
  return {
    eyebrow: '✦  Discovery logged',
    title: challenge.done ?? challenge.light,
    text: quest.message,
    extras: meter(challenge),
  };
}

function finale() {
  const { won } = quest;
  return {
    eyebrow: `✦  ${won.size} discoveries`,
    title: won.size === challenges.length ? 'Sky mastered' : 'Watch complete',
    text: 'Your journal holds the patterns and field tips you’ve learned. Take the live controls for your own sky.',
    extras: row(button('again', 'Play again'), button('openMap', 'Explore sky')),
  };
}
