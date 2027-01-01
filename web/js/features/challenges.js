// Playing a challenge: loading it, scoring taps and going on to the next.

import { star } from '../astronomy/stars.js';
import { challenges } from '../data/challenges.js';
import { dissolve } from '../draw/canvas.js';
import { scenePoint } from '../draw/challenge.js';
import { track } from './analytics.js';
import { showMission } from './mission.js';
import { rememberSky, setMode } from './mode.js';
import { stopMotion } from './motion.js';
import { $, reducedMotion } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { hypot, max, min } from '../lib/math.js';
import { HOUR } from '../lib/time.js';
import { flyTo, lookFrom } from '../sky/camera.js';
import { CHALLENGE, FILM, SKY, app, motion, options, quest, requestDraw, view } from '../state.js';
import { playTone } from '../ui/sound.js';

// Saved under the app's own name, as its first version did.
try {
  quest.won = new Set(JSON.parse(localStorage.nightsky || '[]'));
} catch {}

const current = () => challenges[quest.level];

export function loadChallenge(level) {
  track('challenge started', level + 1);
  const next = challenges[level],
    { az, pitch, focal, cy } = view,
    // Neighboring challenges share a sky, so turn toward the next one. Otherwise cross-fade.
    turns = app.mode === CHALLENGE && level !== quest.level && next.sky === current().sky && !reducedMotion;
  if (!turns) dissolve();
  if (motion.tracking) stopMotion();
  if (app.mode === SKY) rememberSky();
  quest.level = level;
  quest.found.clear();
  quest.victory = quest.hint = quest.finished = false;
  quest.message = '';
  quest.messageUntil = 0;
  quest.focusIndex = -1;
  quest.filmTime = reducedMotion ? 920 : 0;
  quest.filmStart = performance.now();
  setMode(next.light ? FILM : CHALLENGE);
  showSkyOf(next);
  if (turns) {
    const goal = [view.az, view.pitch];
    Object.assign(view, { az, pitch });
    flyTo(...goal, 1, { seconds: 2, from: { focal, cy } });
  }
  showMission();
  requestDraw();
}

function showSkyOf({ sky, face, light }) {
  const { city, time } = sky;
  lookFrom(city, Date.parse(`${time}Z`) - city.zone * HOUR, sky.az, sky.pitch);
  if (face?.star) {
    const s = star(face.star);
    Object.assign(view, { az: s.az + (face.turn ?? 0), pitch: s.alt });
  } else Object.assign(view, face);
  options.faintest = light ? 4.6 : 6.2;
  options.grid = options.lines = options.names = false;
  $('status').innerHTML = `${icon('pin')}${city.name} · ${time.slice(11)}`;
}

// How close a tap must be. A spot on the horizon has nothing to aim at, so it gets more room.
function reachOf(id) {
  const isHorizon = id < 0;
  return isHorizon ? max(25, min(view.w, view.h) * 0.055) : (current().reach ?? 22);
}

// `passing` is for a finger on its way, which shouldn't be told about every miss.
export function tapTarget(x, y, passing = false) {
  if (quest.victory || app.mode !== CHALLENGE || quest.finished) return;
  const { scene, targets, task, miss } = current(),
    distances = targets.map((id) => {
      const [tx, ty] = scenePoint(id);
      return { id, distance: hypot(x - tx, y - ty) };
    }),
    { id, distance } = distances.sort((a, b) => a.distance - b.distance)[0],
    { found } = quest;
  if (distance > reachOf(id)) {
    if (!passing) say(miss);
    return;
  }
  if (found.has(id)) return;
  found.add(id);
  quest.foundAt.set(id, performance.now());
  quest.focusIndex = -1;
  playTone(found.size - 1);
  if (found.size === targets.length) return winChallenge();
  const shapeNote =
    found.size <= 3
      ? 'Three stars make the handle. Four form the bowl.'
      : 'Find the remaining stars to complete the shape.';
  quest.message = `${star(id).name} lit. ${scene === 'dipper' ? shapeNote : task}`;
  showMission();
  requestDraw();
}

// The answer to "What's that light?"
export function nameLight(name) {
  const { light, miss } = current();
  if (name === light) {
    playTone(2);
    winChallenge();
  } else {
    quest.hint = false;
    say(`Look again. ${miss}`);
  }
}

// For a few seconds, in place of the task.
function say(text) {
  quest.message = text;
  quest.messageUntil = performance.now() + 3600;
  showMission();
}

export function expireMessage(now) {
  if (!quest.messageUntil || now <= quest.messageUntil || quest.victory) return;
  quest.message = '';
  quest.messageUntil = 0;
  showMission();
}

function winChallenge() {
  const { found, light } = current();
  track('challenge completed', quest.level + 1);
  quest.victory = true;
  quest.hint = false;
  quest.message = found;
  quest.won.add(quest.level);
  try {
    localStorage.nightsky = JSON.stringify([...quest.won]);
  } catch {}
  showMission();
  requestDraw();
  setTimeout(() => playTone(4), 130);
  setTimeout(() => playTone(7), 290);
  clearTimeout(quest.timer);
  quest.timer = setTimeout(nextChallenge, light ? 5200 : 3900);
}

function nextChallenge() {
  if (document.hidden || !$('panel').hidden) {
    quest.timer = setTimeout(nextChallenge, 350);
  } else if (quest.level < challenges.length - 1) loadChallenge(quest.level + 1);
  else {
    quest.finished = true;
    showMission();
  }
}

// What the menu's Challenges button does, which depends on where you are.
function playOn() {
  if (app.mode === SKY) loadChallenge(quest.level);
  else if (quest.finished) loadChallenge(0);
  else if (quest.victory) {
    clearTimeout(quest.timer);
    nextChallenge();
  } else {
    quest.hint = false;
    quest.message = '';
    showMission();
    requestDraw();
  }
}

function showHint() {
  if (!quest.hint) track('hint used', quest.level + 1);
  quest.hint = true;
  quest.hintAt = null;
  quest.message = '';
  showMission();
  requestDraw();
}

export function initChallenges() {
  $('game').onclick = playOn;
  $('hint').onclick = showHint;
}
