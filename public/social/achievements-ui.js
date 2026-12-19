// Settings › Achievements: the streak, tonight's line and the badge grid.
// Fetched when the page is opened. The functions at the top turn the facts
// into what the app's UI kit draws (ui.stats, ui.badges, ui.item) and touch
// no browser APIs, so they run in Node; the kit does the escaping.

import { check, earnedBadges, markSeen } from './achievements.js';
import { getAccount, prefs } from './index.js';
import { CLOUDY_TYPE } from './streak.js';

const nights = (n) => (n === 1 ? '1 night' : n + ' nights');
const dateOf = (at, year = true) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });

/** The three tiles at the top, for ui.stats. */
export function statTiles(streak, earned, total) {
  return [
    { icon: 'flame', label: 'Streak', value: streak.current, note: streak.current === 1 ? 'night' : 'nights', quiet: !streak.current },
    { icon: 'star', label: 'Best', value: streak.best, note: streak.best === 1 ? 'night' : 'nights', quiet: true },
    { icon: 'medal', label: 'Badges', value: earned, of: total, note: 'earned', quiet: true },
  ];
}

/** What to say about tonight, and whether to offer "Cloudy tonight": { line, cloudy }. */
export function tonightLine(streak) {
  if (streak.activeTonight)
    return { line: 'Tonight counts. ' + (streak.current > 1 ? `That’s ${nights(streak.current)} in a row.` : 'Come back tomorrow night to start a streak.'), cloudy: false };
  if (streak.cloudyTonight) return { line: 'Marked cloudy. Your streak is safe tonight.', cloudy: false };
  return {
    line: streak.current
      ? 'Find a star, finish a challenge or a tour, or spot the Moon tonight to keep your streak.'
      : 'A night counts when you find a star, finish a challenge or a tour, or spot the Moon.',
    // Only while there is a streak to save and a cloudy night left this week.
    cloudy: streak.current > 0 && streak.cloudyLeft > 0,
  };
}

/** One badge as a ui.badges tile. `earned` is its saved state, or undefined. */
export function badgeTile({ badge, progress, goal }, earned) {
  const counting = !earned && goal > 1;
  return {
    id: 'badge-' + badge.id,
    icon: 'badge-' + badge.id,
    title: badge.title,
    earned: !!earned,
    // A badge not yet earned still shows what it is for.
    sealed: false,
    fresh: !!earned && !earned.seen,
    tier: earned ? badge.tier : undefined,
    note: earned ? dateOf(earned.at, false) : counting ? `${progress} / ${goal}` : undefined,
    progress: counting ? progress / goal : undefined,
    label: badge.title + (earned ? ', earned' : counting ? `, ${progress} of ${goal}` : ', not earned yet'),
  };
}

/** A badge in full: { title, description, status }. */
export function badgeDetail({ badge, progress, goal }, earned) {
  return {
    title: badge.title,
    description: badge.description,
    status: earned ? `Earned ${dateOf(earned.at)}.` : goal > 1 ? `${progress} of ${goal} so far.` : 'Not earned yet.',
  };
}

/** Draws the page. hub.arg.badge is a badge id to show in detail. */
export async function render(page, hub, { log, ui }) {
  const { $, badges, btn, heading, item, list, note, paths, stats } = ui,
    { results, streak } = await check(),
    state = earnedBadges(),
    shown = results.filter((r) => !r.badge.secret || state[r.badge.id]),
    hidden = results.length - shown.length,
    tonight = tonightLine(streak),
    account = getAccount();
  if (!page.isConnected) return;
  for (const { badge } of shown) paths['badge-' + badge.id] = badge.icon;
  page.innerHTML =
    stats(statTiles(streak, shown.filter((r) => state[r.badge.id]).length, shown.length)) +
    `<p id="streakTonight">${ui.esc(tonight.line)}</p>` +
    (tonight.cloudy ? '<div class="row">' + btn('cloudyTonight', 'Cloudy tonight') + '</div>' : '') +
    heading('Badges') +
    badges(shown.map((r) => badgeTile(r, state[r.badge.id]))) +
    '<div id="badgeDetail" role="status" hidden></div>' +
    (hidden ? note(`${hidden === 1 ? 'One more badge is' : hidden + ' more badges are'} a secret until earned.`) : '') +
    (account && prefs.get('sync', false) === true ? note('Badges you earn are saved to your account’s repository, which anyone can read.') : '');

  const detail = $('badgeDetail'),
    grid = page.querySelector('.ui-badges');
  const show = (id) => {
    const result = shown.find((r) => r.badge.id === id),
      was = grid.querySelector('[aria-pressed="true"]');
    was?.setAttribute('aria-pressed', 'false');
    if (!result || was?.id === 'badge-' + id) return (detail.hidden = true);
    $('badge-' + id)?.setAttribute('aria-pressed', 'true');
    const { title, description, status } = badgeDetail(result, state[id]);
    detail.innerHTML = list(item({ icon: 'badge-' + id, title, subtitle: description })) + note(status);
    detail.hidden = false;
    detail.scrollIntoView({ block: 'nearest' });
  };
  grid.onclick = (e) => {
    const tile = e.target.closest('.ui-badge');
    if (tile) show(tile.id.slice(6));
  };
  if ($('cloudyTonight'))
    $('cloudyTonight').onclick = async () => {
      $('cloudyTonight').disabled = true;
      // The page is drawn again when the event lands (achievements.js).
      await log({ type: CLOUDY_TYPE });
    };
  if (hub.arg?.badge) show(hub.arg.badge);
  // Having looked at the grid, the new ones are no longer news.
  markSeen();
}
