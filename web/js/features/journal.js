// The journal: a field notebook with the lessons, the challenges, your notes and the rest.

import { challenges } from '../data/challenges.js';
import { checklist, lessonOrder, lessons, practiceLabels } from '../data/lessons.js';
import { updateColors } from '../draw/colors.js';
import { initStatisticsSetting, track } from './analytics.js';
import { loadChallenge } from './challenges.js';
import { drawFigure } from './figure.js';
import { openInstallPanel } from './install.js';
import { openSky } from './mode.js';
import { startTour } from './tour.js';
import { $, button, main } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { recall, remember } from '../lib/storage.js';
import { HOUR } from '../lib/time.js';
import { sweepTo, timeAhead } from '../sky/clock.js';
import { askForPlace } from '../sky/place.js';
import { savedPlace } from '../sky/saved-place.js';
import { CHALLENGE, app, options, quest, requestDraw } from '../state.js';
import { closePanel, openPanel } from '../ui/panel.js';
import { openTargetList } from '../ui/selection.js';
import { toggleMeasuring } from '../ui/sky-controls.js';
import { playTone } from '../ui/sound.js';
import { initTabs, markTab, tabRow } from '../ui/tabs.js';

const tabs = [
  ['lessons', 'Lessons'],
  ['challenges', 'Challenges'],
  ['notes', 'Notes'],
  ['more', 'More'],
];
let openTab = 'lessons';
const mastered = new Set(recall('mastered', []));

export function openJournal(tab = openTab) {
  track(tab === 'lessons' ? 'guide opened' : 'journal opened');
  const pages = { lessons: lessonsPage, challenges: challengesPage, notes: notesPage, more: morePage },
    sections = tabs.map(
      ([key]) =>
        `<section role="tabpanel" id="jpage-${key}" aria-labelledby="jtab-${key}">${pages[key]()}</section>`,
    );
  openPanel(
    'Sky journal',
    tabRow('jtab-', tabs, {
      label: 'Journal sections',
      style: 'dividers',
      controls: (key) => `jpage-${key}`,
    }) + sections.join(''),
  );
  $('panel').classList.add('notebook');
  initTabs('jtab-', tabs, showTab);
  initLessons();
  initChallengeList();
  initNotes();
  initMore();
  showTab(tab);
}

function showTab(tab) {
  openTab = tab;
  markTab('jtab-', tabs, tab);
  for (const [key] of tabs) $(`jpage-${key}`).hidden = key !== tab;
  $('panel').scrollTop = 0;
}

// --- Lessons

function lessonsPage() {
  return `
    <div class="notice">
      <b>Want to find them for real?</b>
      <p>The tour picks what’s up from where you are and leads you there one star at a time.</p>
      ${button('toTour', 'Start tonight’s tour', 'primary entry')}
    </div>
    <p>Start with the dark, then learn to read the sky. Open a lesson, try it outdoors or in the game, and answer its question to tick it off.</p>
    <p class="tally"><b id="courseCount"></b></p>
    <progress id="courseProgress" aria-label="Lessons learned" max="${lessons.length}"></progress>
    ${lessonOrder.map(lessonEntry).join('')}`;
}

function lessonEntry(i) {
  const { title, intro, figure, basics, more, outside, question, answers, why, practice } = lessons[i],
    known = mastered.has(i),
    label = practiceLabels[practice] ?? 'Practice in the sky';
  return `
    <details class="topic" id="topic${i}">
      <summary><span id="badge${i}">${known ? '✓' : '○'}</span> ${title}</summary>
      <p><b>${intro}</b></p>
      ${figure ? drawFigure(figure, savedPlace()?.lat) : ''}
      <p>${basics}</p>
      <p>${typeof more === 'function' ? more() : more}</p>
      <p class="notice">${outside}</p>
      ${button(`try${i}`, label, 'primary')}
      <fieldset>
        <legend>${question}</legend>
        ${answers.map((answer, j) => button(`answer${i}-${j}`, answer, 'entry')).join('')}
        <p role="status" id="explain${i}">${known ? why : ''}</p>
      </fieldset>
    </details>`;
}

function initLessons() {
  $('toTour').onclick = startTour;
  showProgress();
  lessons.forEach(({ answers, practice }, i) => {
    $(`topic${i}`).ontoggle = (e) => {
      if (e.target.open) track('topic opened', i + 1);
    };
    $(`try${i}`).onclick = () => practise(practice);
    answers.forEach((_, j) => ($(`answer${i}-${j}`).onclick = () => answerLesson(i, j)));
  });
}

function showProgress() {
  $('courseCount').textContent = `${mastered.size} of ${lessons.length} lessons learned`;
  $('courseProgress').value = mastered.size;
}

function answerLesson(i, answer) {
  const { correct, why } = lessons[i],
    isRight = answer === correct;
  $(`explain${i}`).textContent = `${isRight ? 'Correct.' : 'Try again.'} ${why}`;
  if (!isRight) return;
  $(`badge${i}`).textContent = '✓';
  if (!mastered.has(i)) track('topic mastered', i + 1);
  mastered.add(i);
  remember('mastered', [...mastered]);
  showProgress();
  playTone(3);
}

function practise(practice) {
  if (typeof practice === 'number') return loadChallenge(practice);
  if (practice === 'journal') return showTab('notes');
  if (practice === 'night') {
    toggleRedLight();
    return closePanel();
  }
  closePanel();
  openSky();
  if (practice === 'place') askForPlace();
  if (practice === 'measure' && !app.measuring) toggleMeasuring();
  if (practice === 'time') sweepTo(timeAhead() + 6 * HOUR, { seconds: 9 });
}

// --- Challenges

const canPickFromList = () => app.mode === CHALLENGE && !quest.victory;

function challengesPage() {
  const entries = challenges.map(({ name, found }, i) => {
    const won = quest.won.has(i);
    return `
      <button class="entry" id="go${i}">${name}<span>${won ? '★ Logged' : 'Play'}</span></button>
      ${won ? `<p>${found}</p>` : ''}`;
  });
  return `
    <p class="tally"><b>${quest.won.size} of ${challenges.length} found</b></p>
    <p>Jump to any challenge. A star marks each discovery you’ve logged.</p>
    ${canPickFromList() ? button('listAction', 'Choose targets from a list', 'entry') : ''}
    ${entries.join('')}`;
}

function initChallengeList() {
  if (canPickFromList()) $('listAction').onclick = openTargetList;
  challenges.forEach((_, i) => ($(`go${i}`).onclick = () => loadChallenge(i)));
}

// --- Notes

function notesPage() {
  const tasks = checklist.map(
    (task, i) =>
      `<label class="tick"><input id="task${i}" type="checkbox"${recall(`task${i}`, false) ? ' checked' : ''}>${task}</label>`,
  );
  return `
    <label>Observing notes<textarea id="log" rows="7" placeholder="Date, place, direction, what you saw…"></textarea></label>
    <p id="savedNote" role="status">Notes stay on this device.</p>
    <h3>Out in the field</h3>
    ${tasks.join('')}`;
}

function initNotes() {
  const log = $('log');
  log.value = recall('log', '');
  log.oninput = () => {
    remember('log', log.value);
    $('savedNote').textContent =
      recall('log', null) === log.value
        ? 'Saved on this device.'
        : 'Storage unavailable. Copy your note before closing.';
  };
  checklist.forEach((_, i) => ($(`task${i}`).onchange = (e) => remember(`task${i}`, e.target.checked)));
}

// --- More

const redLightLabel = () => `${icon('moon')}${options.red ? 'Restore color' : 'Red light for dark eyes'}`;

function morePage() {
  return `
    ${button('night', redLightLabel(), 'entry')}
    ${button('offlineHelp', `${icon('download')}Install & use offline`, 'entry')}
    <h3>Privacy</h3>
    <label class="tick"><input id="statistics" type="checkbox" aria-describedby="statisticsNote">Share usage statistics</label>
    <p id="statisticsNote"></p>
    ${$('notes').innerHTML}
    <p>The star-finding tips are also <a href="./guide/">a web page you can share</a>.</p>`;
}

function initMore() {
  $('night').onclick = toggleRedLight;
  $('offlineHelp').onclick = openInstallPanel;
  initStatisticsSetting();
}

function toggleRedLight() {
  options.red = !options.red;
  main.classList.toggle('red', options.red);
  updateColors();
  requestDraw();
  $('night').innerHTML = redLightLabel();
}
