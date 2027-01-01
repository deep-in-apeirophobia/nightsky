import { moon, stars } from '../astronomy/stars.js';
import { faceTarget } from '../features/guide.js';
import { phoneSky } from '../features/motion.js';
import { $ } from '../lib/dom.js';
import { openPanel } from './panel.js';

export function openStarFinder() {
  const advice = phoneSky()
    ? 'Choose a star and your phone leads you to it in the real sky.'
    : 'Choose a star to face it. Heights are relative to the horizon at the selected time.';
  openPanel(
    'Find a star',
    `<label>Star or pattern<input id="searchStars" type="search" autocomplete="off" placeholder="Polaris, Sirius, Orion, Moon…"></label>
    <p>${advice}</p>
    <div id="matches"></div>`,
  );
  $('searchStars').oninput = showMatches;
  showMatches();
  $('searchStars').focus();
}

// Stars that are up come first, then the brightest. Without a search, everything that is up.
function findStars(term) {
  const matches = (s) =>
    term
      ? `${s.name} ${s.pattern || ''}`.toLowerCase().includes(term)
      : s.alt >= 0 && s.name && !s.name.startsWith('HYG');
  return [moon, ...stars]
    .filter(matches)
    .sort((a, b) => Number(b.alt >= 0) - Number(a.alt >= 0) || a.magnitude - b.magnitude)
    .slice(0, 20);
}

function showMatches() {
  const found = findStars($('searchStars').value.trim().toLowerCase()),
    entries = found.map((s, i) => {
      const isUp = s.alt >= 0,
        where = isUp ? `${Math.round(s.alt)}° high · ${Math.round(s.az)}°` : 'Below horizon';
      return `<button class="entry" id="match${i}"${isUp ? '' : ' disabled'}>${s.name}<span>${where}</span></button>`;
    });
  $('matches').innerHTML = entries.join('') || '<p>No matching star. Try a shorter name.</p>';
  found.forEach((s, i) => ($(`match${i}`).onclick = () => faceTarget(s)));
}
