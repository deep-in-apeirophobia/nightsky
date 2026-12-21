// The screens for stargazing events. Loaded the first time someone opens
// Settings › Events or a shared event link.
//
// The list is the Events page of the settings hub (renderEvents). Every other
// screen is one `open…` function that builds a panel from small `render…`
// functions returning HTML, then wires its controls; its back button returns
// to the list. Layout comes from the app's UI kit, and the few `ne-` classes
// are this feature's own. Everything that came from a record is escaped, by
// the kit or by safe().

import { getAccount, getAgent, log, openSettings, prefs, ui } from './index.js';
import * as core from './events-core.js';

const { EVENT, RSVP } = core;
const MINUTE = 60000;
const safe = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const $ = (id) => document.getElementById(id);
const hook = () => window.nightsky?.sky;
const online = () => navigator.onLine !== false;
// Links made here open this copy of the app; the record itself always points at the real one.
const linkFor = (uri) => core.eventLink(uri, location.origin + location.pathname);

const known = new Map(); // uri -> event, so a list row opens at once

// ---- Words -----------------------------------------------------------------

const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const day = (ms) =>
  new Date(ms).toLocaleDateString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(new Date(ms).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  });
const zoneName = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'your time zone';
  } catch {
    return 'your time zone';
  }
};
const span = (minutes) => {
  const h = Math.floor(minutes / 60),
    m = minutes % 60;
  return [h && h + ' h', m && m + ' min'].filter(Boolean).join(' ') || '0 min';
};
function when(event) {
  if (event.startsAt == null) return 'Time to be announced';
  const end = event.endsAt > event.startsAt ? event.endsAt : null,
    sameDay = end && day(end) === day(event.startsAt);
  return day(event.startsAt) + ', ' + clock(event.startsAt) + (end ? ' – ' + (sameDay || end - event.startsAt < 18 * 3600000 ? '' : day(end) + ', ') + clock(end) : '');
}
const isPast = (event) => event.startsAt != null && (event.endsAt ?? event.startsAt + 2 * 3600000) < Date.now();
const REPLY = { going: 'Going', interested: 'Interested', notgoing: 'Not going' };
const explain = (error) =>
  !online()
    ? 'You’re offline. Try again when you’re connected.'
    : error?.status === 400 || error?.status === 404
      ? 'That event can’t be found. It may have been deleted.'
      : /scope|permission|forbidden/i.test(error?.message || '') || error?.status === 403
        ? 'Nightsky isn’t allowed to save that yet. Sign out and sign in again under Settings › Account & sharing, then try once more.'
        : 'That didn’t work. ' + (error?.message || 'Try again in a moment.');

// ---- Styles, added once ----------------------------------------------------

function style() {
  if ($('neStyle')) return;
  const sheet = document.createElement('style');
  sheet.id = 'neStyle';
  sheet.textContent = `
#panel .ne-when { font-size: 17px; color: var(--paper); margin-bottom: 6px; }
#panel .ne-where, #panel .ne-host { margin-bottom: 6px; }
#panel .ne-text { white-space: pre-wrap; overflow-wrap: anywhere; margin-top: 14px; }
.ne-flag { border-color: var(--gold); }
#panel .ne-flag p { color: var(--gold); margin: 0; }
.ne-dome { display: block; width: min(100%, 260px); aspect-ratio: 1; margin: 14px auto; }
.ne-form textarea { resize: vertical; }
#neOpenForm { margin-top: 16px; }
`;
  document.head.append(sheet);
}

// ---- The sky for an event --------------------------------------------------

// What the app needs to draw a place: [name, latitude, longitude, UTC hours].
// The hours are this device's at that moment, which is what its clock will show.
const siteFor = (lat, lon, ms) => ['Event', lat, lon, -new Date(ms).getTimezoneOffset() / 60];

/**
 * Everything worked out locally about the sky for a start, an end and,
 * optionally, a place. Used by the event page and, live, by the form.
 */
function skyFor({ startsAt, endsAt, lat, lon }) {
  if (startsAt == null || !Number.isFinite(startsAt)) return null;
  const end = endsAt > startsAt ? endsAt : startsAt + 2 * 3600000,
    placed = lat != null && lon != null,
    out = { placed, end, moon: core.moonFor(startsAt, end, placed ? lat : null, placed ? lon : null), dark: null, at: startsAt, tour: null, moonAt: null };
  if (!placed) return out;
  out.dark = core.darkness(startsAt, lat, lon);
  // Show the sky once it is dark, if that happens before everyone goes home.
  if (out.dark.state === 'evening' && out.dark.dark < end) out.at = out.dark.dark;
  try {
    out.tour = hook()?.at(siteFor(lat, lon, out.at), out.at) ?? null;
  } catch (error) {
    console.warn('Nightsky: sky preview', error);
  }
  out.moonAt = core.moonPosition(out.at, lat, lon);
  return out;
}

/** The sky in sentences: [{ text (HTML), gentle }]. `plain` drops the markup, for pasting into a description. */
function skyFacts(sky, startsAt) {
  const facts = [],
    add = (label, text, gentle = false) => facts.push({ label, text, gentle });
  const { dark, moon, end } = sky;
  if (dark) {
    if (dark.state === 'light') add('Darkness', 'It doesn’t get fully dark here on this date. Bright stars and the Moon are still worth it.', true);
    else if (dark.state === 'dark') add('Darkness', 'Dark all day at this time of year.');
    else if (dark.state === 'night') add('Darkness', `Dark from ${clock(dark.dark)}${dark.light ? ' until ' + clock(dark.light) : ''}${dark.sunset ? ' (sunset ' + clock(dark.sunset) + ')' : ''}.`);
    else if (dark.dark >= end) add('Darkness', `Not dark until ${clock(dark.dark)}, after this ends. Later would show more stars.`, true);
    else add('Darkness', `Dark from ${clock(dark.dark)}, ${span(dark.wait)} after the start${dark.sunset ? ' (sunset ' + clock(dark.sunset) + ')' : ''}.`);
  }
  let where = '';
  if (moon.up === true) where = moon.set && moon.set < end ? ` Up at the start, sets ${clock(moon.set)}.` : ' Up the whole time.';
  else if (moon.up === false) where = moon.rise && moon.rise < end ? ` Rises ${clock(moon.rise)}.` : ' Below the horizon the whole time.';
  add('Moon', `${moon.name}, ${moon.lit}% lit.${where}`);
  if (moon.nearFull && moon.during !== false)
    add('', 'The Moon will be bright, so faint stars and the Milky Way will be hard to see. Bright stars, planets and the Moon itself will still look good.', true);
  if (sky.tour?.stops.length) add(sky.at > startsAt ? 'Once it’s dark' : 'On the tour', sky.tour.stops.join(', ') + '.');
  return facts;
}

function renderSky(sky, startsAt) {
  if (!sky) return '';
  const facts = skyFacts(sky, startsAt);
  const { item, list } = ui();
  return (
    list(
      facts.map((f) => item({ icon: f.gentle ? 'hint' : f.label === 'Moon' ? 'moon' : f.label === 'Darkness' ? 'clock' : 'stars', title: f.label || 'Moonlight', subtitle: f.text })),
      'The sky that night',
    ) +
    (sky.tour ? `<canvas class="ne-dome" id="neDome" width="520" height="520" role="img" aria-label="The sky at ${safe(clock(sky.at))}: the brightest stars and patterns above the horizon, north at the top."></canvas>` : '')
  );
}

/** The whole sky as a disc: zenith in the middle, horizon at the rim, north up and east left, as it looks lying on your back. */
function drawDome(canvas, sky) {
  if (!canvas || !sky.tour) return;
  const ctx = canvas.getContext('2d'),
    size = canvas.width,
    middle = size / 2,
    radius = middle - 34,
    look = getComputedStyle(document.documentElement),
    tone = (name, fallback) => look.getPropertyValue(name).trim() || fallback,
    at = (az, alt) => {
      const r = (radius * (90 - alt)) / 90,
        a = (az * Math.PI) / 180;
      return [middle - r * Math.sin(a), middle - r * Math.cos(a)];
    };
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = tone('--ink', '#050914');
  ctx.strokeStyle = tone('--edge', '#ffffff20');
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(middle, middle, radius, 0, 7);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = tone('--soft', '#cbd6e5');
  ctx.globalAlpha = 0.45;
  for (const line of sky.tour.lines) {
    ctx.beginPath();
    line.forEach(([az, alt], i) => ctx[i ? 'lineTo' : 'moveTo'](...at(az, alt)));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = tone('--paper', '#fffaf1');
  for (const [az, alt, m] of sky.tour.stars) {
    ctx.beginPath();
    ctx.arc(...at(az, alt), Math.max(1.6, 6.2 - 1.35 * m), 0, 7);
    ctx.fill();
  }
  if (sky.moonAt?.alt > 0) {
    const [x, y] = at(sky.moonAt.az, sky.moonAt.alt);
    ctx.fillStyle = tone('--gold', '#ffce77');
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, 7);
    ctx.fill();
    ctx.font = '600 22px ' + tone('--font-sans', 'sans-serif');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Moon', x + 19, y);
  }
  ctx.fillStyle = tone('--soft', '#cbd6e5');
  ctx.font = '600 24px ' + tone('--font-sans', 'sans-serif');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [letter, az] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) {
    const a = (az * Math.PI) / 180;
    ctx.fillText(letter, middle - (radius + 18) * Math.sin(a), middle - (radius + 18) * Math.cos(a));
  }
}

// ---- Remembered on this device ---------------------------------------------

// The last few events opened here, whole, so they still open offline and a
// logged-out guest can find the one they were invited to again.
const recent = () => (prefs.get('events.recent', []) || []).filter((r) => r && typeof r.uri === 'string');
function remember(event) {
  prefs.set('events.recent', [{ uri: event.uri, cid: event.cid, value: event.value, host: event.host ?? null }, ...recent().filter((r) => r.uri !== event.uri)].slice(0, 8));
}
const forget = (uri) => prefs.set('events.recent', recent().filter((r) => r.uri !== uri));
const fromRecent = (uri) => {
  const kept = recent().find((r) => r.uri === uri),
    event = kept && core.readEvent(kept);
  return event ? { ...event, host: kept.host } : null;
};

// ---- The list --------------------------------------------------------------

function renderRow(event, extra = '') {
  const bits = [when(event), event.place?.name, event.status === 'cancelled' ? 'Cancelled' : '', extra].filter(Boolean);
  return ui().row({ icon: 'calendar', title: event.name, subtitle: bits.join(' · '), data: { uri: event.uri } });
}
const renderRows = (events, extra = () => '') => ui().list(events.map((e) => renderRow(e, extra(e))));
const renderEmpty = (text) => ui().note(text);
// Where signing in happens, as a link.
const accountLink = () => ui().link({ label: 'Account & sharing', data: { account: '' } });
const wireAccount = (root) => root.querySelectorAll('[data-account]').forEach((b) => (b.onclick = () => openSettings('account')));
/** A screen under the Events page: its back button returns to the list. */
const screen = (title, body) => {
  ui().panel(title, body, true, () => openEvents());
  wireAccount(ui().$('panel'));
};
// Coming up first, soonest at the top; then what has passed, latest first.
function inOrder(events) {
  const ahead = events.filter((e) => !isPast(e)).sort((a, b) => (a.startsAt ?? Infinity) - (b.startsAt ?? Infinity)),
    behind = events.filter(isPast).sort((a, b) => b.startsAt - a.startsAt);
  return [...ahead, ...behind];
}

/** Opens the Events page of the settings hub. `message` is shown in its status line. */
export const openEvents = (message = '') => openSettings('events', message ? { message } : undefined);

/** Settings › Events: host one, open a link, and the events you host, replied to or opened. */
export async function renderEvents(page, hub) {
  style();
  const { heading, note } = ui(),
    account = getAccount(),
    seen = recent().map(core.readEvent).filter(Boolean);
  page.innerHTML =
    (account
      ? '<p>Plan a night under the stars with other people, or open one you were invited to.</p>' + ui().actions('<button type="button" class="primary" id="neNew">Plan an event</button>')
      : '<p>Anyone can open an event and add it to their calendar. Hosting one, or saying you’re going, needs an account.</p>' + accountLink()) +
    note(hub.arg?.message || '', 'neNote') +
    '<form id="neOpenForm"><label>Open an event link<input id="neLink" type="text" inputmode="url" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Paste a link someone sent you"></label><div class="row spread"><span></span><button>Open</button></div></form>' +
    (account ? heading('You’re hosting') + '<div id="neMine">' + renderEmpty('Looking…') + '</div>' + heading('You replied to') + '<div id="neReplied">' + renderEmpty('Looking…') + '</div>' : '') +
    (seen.length ? heading('Opened on this device') + '<div id="neRecent">' + renderRows(seen) + '</div>' : '');
  wireAccount(page);
  const rows = (box) => box?.querySelectorAll('[data-uri]').forEach((row) => (row.onclick = () => openEvent(row.dataset.uri)));
  rows($('neRecent'));
  if ($('neNew')) $('neNew').onclick = () => openForm();
  $('neOpenForm').onsubmit = (e) => {
    e.preventDefault();
    const uri = core.eventFromHash($('neLink').value);
    if (uri) openEvent(uri);
    else $('neNote').textContent = 'That doesn’t look like an event link. It should contain “#event=”.';
  };
  if (!account) return;

  const fill = (id, html) => {
    if (!page.isConnected || !$(id)) return false; // the panel has moved on
    $(id).innerHTML = html;
    rows($(id));
    return true;
  };
  const mine = core.listPublic(account.did, EVENT, 50).then(
    (records) => {
      const events = inOrder(records.map(core.readEvent).filter(Boolean));
      for (const event of events) known.set(event.uri, { ...event, host: account.handle });
      fill('neMine', events.length ? renderRows(events) : renderEmpty('Nothing yet. Plan one and share the link.'));
    },
    (error) => fill('neMine', renderEmpty(explain(error))),
  );
  const replied = core.listPublic(account.did, RSVP, 50).then(
    async (records) => {
      const replies = new Map();
      for (const { value } of records) {
        const reply = core.readRsvp(value);
        if (reply && !replies.has(reply.uri) && replies.size < 12) replies.set(reply.uri, reply.status);
      }
      const events = (await Promise.allSettled([...replies.keys()].map((uri) => core.fetchEvent(uri)))).filter((r) => r.status === 'fulfilled').map((r) => r.value);
      for (const event of events) known.set(event.uri, event);
      fill('neReplied', events.length ? renderRows(inOrder(events), (e) => REPLY[replies.get(e.uri)]) : renderEmpty('No replies yet.'));
    },
    (error) => fill('neReplied', renderEmpty(explain(error))),
  );
  await Promise.allSettled([mine, replied]);
}

/** Opens the event named in a location hash or a pasted link. */
export function openFromHash(hash) {
  const uri = core.eventFromHash(hash);
  if (uri) return openEvent(uri);
  style();
  screen('Stargazing event', '<p>This link doesn’t point to an event. Ask whoever sent it for a new one.</p>');
}

// ---- One event -------------------------------------------------------------

function renderHead(event) {
  const place = event.place,
    spot = place?.lat != null ? ` <span class="ne-approx">(near ${safe(Math.abs(place.lat).toFixed(1))}°${place.lat < 0 ? 'S' : 'N'}, ${safe(Math.abs(place.lon).toFixed(1))}°${place.lon < 0 ? 'W' : 'E'})</span>` : '';
  return (
    (event.status === 'cancelled' ? '<div class="notice ne-flag"><p>This event has been cancelled.</p></div>' : '') +
    (event.status === 'postponed' ? '<div class="notice ne-flag"><p>This event has been postponed. No new date yet.</p></div>' : '') +
    `<p class="ne-when"><b>${safe(when(event))}</b></p>` +
    (event.startsAt != null ? `<p class="ui-note">${isPast(event) ? 'This event has passed. ' : ''}Times are shown in ${safe(zoneName())} time.</p>` : '') +
    (place?.name || spot ? `<p class="ne-where">${safe(place.name || 'Location')}${spot}</p>` : event.mode === 'virtual' ? '<p class="ne-where">Online</p>' : '') +
    `<p class="ne-host">Hosted by ${event.host ? '<b>@' + safe(event.host) + '</b>' : 'someone on the AT Protocol'}</p>` +
    (event.description ? `<p class="ne-text">${safe(event.description)}</p>` : '') +
    (event.lookFor ? `<p class="ne-look"><b>Look for</b> · ${safe(event.lookFor)}</p>` : '') +
    event.links.map((l) => `<p class="ne-link"><a href="${safe(l.uri)}" target="_blank" rel="noopener noreferrer">${safe(l.name)}</a></p>`).join('')
  );
}

function renderReply(event, account) {
  const { heading, note, tabs } = ui();
  if (isPast(event) || event.status === 'cancelled') return '';
  if (!account) return heading('Going?') + '<p>You don’t need an account to come along. To tell the host, sign in.</p>' + accountLink() + note('', 'neCount');
  return (
    heading('Going?') +
    tabs(
      core.RSVP_STATES.map((s) => ({ label: REPLY[s], data: { reply: s } })),
      'Your reply',
    ) +
    note('Your reply is public, like the event.', 'neReplyNote') +
    note('', 'neCount')
  );
}

function renderActions(event, account) {
  const { actions, btn, heading, note } = ui();
  return (
    actions([event.startsAt != null ? btn('neCal', 'Add to calendar') : '', btn('neShare', 'Share'), account ? btn('nePost', 'Post to Bluesky') : '']) +
    note('', 'neActNote') +
    (account?.did === event.did
      ? heading('Your event') + actions([btn('neEdit', 'Edit'), event.status === 'cancelled' ? btn('neRestore', 'Un-cancel') : btn('neCancel', 'Cancel event'), btn('neDelete', 'Delete')])
      : '')
  );
}

function renderEvent(event, sky, account) {
  return (
    '<div class="ne-event">' +
    renderHead(event) +
    (sky ? ui().heading('The sky that night') + renderSky(sky, event.startsAt) + (sky.tour ? '<div class="row"><button type="button" id="neSky">Open the sky at this time</button></div>' : '') : '') +
    renderReply(event, account) +
    renderActions(event, account) +
    '</div>'
  );
}

function download(name, text, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
const fileName = (event) =>
  (event.name
    .normalize('NFKD')
    .replace(/[^\w]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .toLowerCase() || 'stargazing') + '.ics';

async function share(event, note) {
  const url = linkFor(event.uri),
    text = `${event.name}${event.startsAt != null ? ' · ' + when(event) : ''}`;
  try {
    if (navigator.share) return await navigator.share({ title: event.name, text, url });
    await navigator.clipboard.writeText(url);
    note('Link copied.');
  } catch (error) {
    if (error?.name === 'AbortError') return; // closed the share sheet
    // No share sheet and no clipboard: show the link to copy by hand.
    note(url);
  }
}

/** Draws an event that is already in hand. */
function showEvent(event, message = '') {
  style();
  known.set(event.uri, event);
  remember(event);
  const account = getAccount(),
    // An online event with no place has no sky to speak of.
    sky = event.mode === 'virtual' && event.place?.lat == null ? null : skyFor({ startsAt: event.startsAt, endsAt: event.endsAt, lat: event.place?.lat, lon: event.place?.lon });
  screen(safe(event.name), renderEvent(event, sky, account));
  const panelFor = event.uri,
    here = () => document.querySelector('.ne-event') && showing === panelFor,
    note = (id) => (text) => here() && $(id) && ($(id).textContent = text);
  showing = panelFor;
  if (message) note('neActNote')(message);
  if (sky) drawDome($('neDome'), sky);

  if ($('neSky')) $('neSky').onclick = () => hook().open(siteFor(event.place.lat, event.place.lon, sky.at), sky.at);
  if ($('neCal')) $('neCal').onclick = () => download(fileName(event), core.toICS(event), 'text/calendar;charset=utf-8');
  $('neShare').onclick = () => share(event, note('neActNote'));
  if ($('nePost')) $('nePost').onclick = () => openPost(event);

  // Replies.
  const buttons = [...document.querySelectorAll('.ne-event [data-reply]')],
    mark = (status) => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.reply === status)));
  if (buttons.length) {
    if (!core.allowed(account.scope, RSVP)) {
      buttons.forEach((b) => (b.disabled = true));
      note('neReplyNote')('To reply, sign out and sign in again under Settings › Account & sharing, so Nightsky can ask to save replies.');
    } else {
      core
        .listPublic(account.did, RSVP, 100)
        .then((records) => {
          const mineIs = records.map((r) => core.readRsvp(r.value)).find((r) => r?.uri === event.uri);
          if (mineIs && here()) mark(mineIs.status);
        })
        .catch(() => {});
      for (const button of buttons)
        button.onclick = async () => {
          const status = button.dataset.reply;
          if (!event.cid) return note('neReplyNote')('This event can’t take replies from here.');
          buttons.forEach((b) => (b.disabled = true));
          note('neReplyNote')('Saving…');
          try {
            const agent = await getAgent();
            if (!agent) throw new Error(online() ? 'Your sign-in has run out. Sign in again under Settings › Account & sharing.' : '');
            await core.setRsvp(agent, event, status);
            if (here()) mark(status);
            note('neReplyNote')(status === 'notgoing' ? 'Saved. The host can see you can’t make it.' : 'Saved. The host can see your reply.');
            log({ type: 'eventRsvp', event: event.uri, status }).catch(() => {});
            count();
          } catch (error) {
            note('neReplyNote')(explain(error));
          }
          buttons.forEach((b) => (b.disabled = false));
        };
    }
  }
  const count = () =>
    $('neCount') &&
    core.replyCount(event.uri).then((total) => {
      if (total && here() && $('neCount')) $('neCount').textContent = total === 1 ? '1 person has replied.' : total + ' people have replied.';
    });
  count();

  // The host's own controls.
  const change = (label, work, done) => async () => {
    note('neActNote')(label);
    try {
      const agent = await getAgent();
      if (!agent) throw new Error(online() ? 'Your sign-in has run out. Sign in again under Settings › Account & sharing.' : '');
      await work(agent);
      done();
    } catch (error) {
      note('neActNote')(explain(error));
    }
  };
  const restate = (status) =>
    change('Saving…', (agent) => core.updateEvent(agent, event, { ...formValues(event), status }), () => openEvent(event.uri, { fresh: true }));
  if ($('neEdit')) $('neEdit').onclick = () => openForm(event);
  if ($('neCancel')) $('neCancel').onclick = () => confirm('Cancel this event? People who open it will see that it’s off.') && restate('cancelled')();
  if ($('neRestore')) $('neRestore').onclick = restate('scheduled');
  if ($('neDelete'))
    $('neDelete').onclick = () =>
      confirm('Delete this event for everyone? Links to it will stop working.') &&
      change(
        'Deleting…',
        (agent) => core.deleteEvent(agent, event),
        () => {
          known.delete(event.uri);
          forget(event.uri);
          openEvents('Event deleted.');
        },
      )();
}
let showing = null;

/**
 * Opens an event by its at:// address, signed in or not. What this device
 * already has is shown at once and then refreshed from the host's server.
 */
export async function openEvent(uri, { fresh = false, message = '' } = {}) {
  style();
  const kept = fresh ? null : known.get(uri) || fromRecent(uri);
  if (kept) showEvent(kept, message);
  else {
    showing = uri;
    screen('Stargazing event', '<p id="neLoading" role="status">Finding the event…</p>');
  }
  try {
    const event = await core.fetchEvent(uri);
    // Still on this event, and not in the middle of anything.
    if (showing !== uri || !($('neLoading') || document.querySelector('.ne-event'))) return;
    if (!kept || kept.cid !== event.cid || kept.host !== event.host) showEvent(event, message);
  } catch (error) {
    if (showing !== uri) return;
    if (kept) {
      if ($('neActNote') && !message) $('neActNote').textContent = online() ? 'Showing the copy saved on this device.' : 'You’re offline. Showing the copy saved on this device.';
    } else if ($('neLoading')) {
      screen('Stargazing event', `<p role="status">${safe(explain(error))}</p><div class="row spread"><span></span><button type="button" class="primary" id="neRetry">Try again</button></div>`);
      $('neRetry').onclick = () => openEvent(uri);
    }
  }
}

// ---- Hosting ---------------------------------------------------------------

const LENGTHS = [60, 90, 120, 180, 240, 360, 480];
// A datetime-local value, in this device's zone, and back.
const toField = (ms) => {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * MINUTE);
  return d.toISOString().slice(0, 16);
};
const fromField = (text) => (text ? new Date(text).getTime() : NaN);
// 9 pm tonight, or tomorrow if that has gone.
function nextEvening() {
  const d = new Date();
  d.setHours(21, 0, 0, 0);
  if (d.getTime() < Date.now() + 30 * MINUTE) d.setDate(d.getDate() + 1);
  return d.getTime();
}
/** An event as the form holds it. */
function formValues(event) {
  return {
    name: event?.name ?? '',
    startsAt: event?.startsAt ?? nextEvening(),
    minutes: event?.minutes ?? 120,
    place: event?.place?.name ?? '',
    lat: event?.place?.lat ?? '',
    lon: event?.place?.lon ?? '',
    description: event?.description ?? '',
    lookFor: event?.lookFor ?? '',
    status: event?.status ?? 'scheduled',
  };
}

function renderForm(values, editing) {
  const sky = hook(),
    saved = sky?.saved(),
    lengths = [...new Set([...LENGTHS, values.minutes])].sort((a, b) => a - b);
  return (
    '<form class="ne-form" id="neForm">' +
    `<label>Name<input id="neName" type="text" maxlength="${core.NAME_MAX}" required value="${safe(values.name)}" placeholder="Geminids from the dunes"></label>` +
    '<div class="ui-pair">' +
    `<label style="flex:2">Starts<input id="neStart" type="datetime-local" required value="${safe(toField(values.startsAt))}"></label>` +
    `<label>Lasts<select id="neLength">${lengths.map((m) => `<option value="${m}" ${m === values.minutes ? 'selected' : ''}>${span(m)}</option>`).join('')}</select></label>` +
    '</div>' +
    `<p class="ui-note">In ${safe(zoneName())} time, this device’s zone. Guests see it in theirs.</p>` +
    `<label>Where to meet<input id="nePlace" type="text" maxlength="${core.NAME_MAX}" required value="${safe(values.place)}" placeholder="Car park at West Beach"></label>` +
    '<fieldset><legend>Sky location, optional</legend>' +
    '<p class="ui-note">Lets Nightsky work out darkness, the Moon and the sky for you and your guests. It’s published with the event, rounded to about 11 km. Nothing is taken from this device’s location; choose it yourself or leave it out.</p>' +
    '<label>Near<select id="neSpot"><option value="">Don’t include</option>' +
    (saved ? '<option value="saved">The place set in my sky, rounded</option>' : '') +
    (sky?.cities ?? []).map((c, i) => `<option value="${i}">${safe(c[0])}</option>`).join('') +
    '<option value="own">Other coordinates</option></select></label>' +
    '<div class="ui-pair">' +
    `<label>Latitude (+ north)<input id="neLat" type="number" step="0.1" min="-90" max="90" inputmode="decimal" value="${safe(values.lat)}"></label>` +
    `<label>Longitude (+ east)<input id="neLon" type="number" step="0.1" min="-180" max="180" inputmode="decimal" value="${safe(values.lon)}"></label>` +
    '</div></fieldset>' +
    '<section id="neFormSky" aria-live="polite"></section>' +
    `<label>Details<textarea id="neText" maxlength="2400" placeholder="What to bring, where to park, what happens if it’s cloudy">${safe(values.description)}</textarea></label>` +
    `<label>What to look for, optional<input id="neLook" type="text" maxlength="300" value="${safe(values.lookFor)}" placeholder="Orion, the Pleiades, Jupiter"></label>` +
    '<p class="ui-note">Events are public. Anyone can read this one, here and in other calendar apps on the AT Protocol such as Smoke Signal.</p>' +
    '<p class="ui-note warn" id="neProblem" role="alert"></p>' +
    `<div class="row spread"><button type="button" id="neBack">Back</button><button class="primary" id="neSave">${editing ? 'Save changes' : 'Publish event'}</button></div>` +
    '</form>'
  );
}

/** The form to plan an event, or to edit one of your own. */
export function openForm(event = null) {
  style();
  const account = getAccount();
  if (!account) return openEvents('Sign in under Account & sharing to plan an event.');
  if (!core.allowed(account.scope, EVENT)) return openEvents('To plan an event, sign out and sign in again under Account & sharing, so Nightsky can ask to save events.');
  const values = formValues(event);
  ui().panel(event ? 'Edit event' : 'Plan an event', renderForm(values, !!event), true, () => (event ? showEvent(event) : openEvents()));

  // "What to look for" follows the tour until the host types their own.
  let suggested = '';
  const read = () => {
    const start = fromField($('neStart').value);
    return {
      name: $('neName').value,
      startsAt: start,
      minutes: Number($('neLength').value),
      place: $('nePlace').value,
      lat: $('neLat').value,
      lon: $('neLon').value,
      description: $('neText').value,
      lookFor: $('neLook').value,
      status: values.status,
    };
  };
  const preview = () => {
    const now = read(),
      point = core.coarse(now.lat, now.lon),
      sky = skyFor({ startsAt: now.startsAt, endsAt: now.startsAt + now.minutes * MINUTE, lat: point ? Number(point.latitude) : null, lon: point ? Number(point.longitude) : null });
    $('neFormSky').innerHTML = sky ? ui().heading('The sky that night') + renderSky(sky, now.startsAt) + (point ? '' : ui().note('Add a sky location for darkness, moonrise and what the tour would show.')) : '';
    if (sky) drawDome($('neDome'), sky);
    const stops = sky?.tour?.stops.slice(0, 5).join(', ') ?? '';
    if ($('neLook').value === suggested) $('neLook').value = suggested = stops;
  };
  if (values.lat !== '') $('neSpot').value = 'own';
  $('neSpot').onchange = () => {
    const choice = $('neSpot').value,
      saved = hook()?.saved(),
      spot = choice === 'saved' ? saved : hook()?.cities[Number(choice)];
    if (choice === '') $('neLat').value = $('neLon').value = '';
    else if (choice !== 'own' && spot) {
      const point = core.coarse(spot[1], spot[2]);
      $('neLat').value = point.latitude;
      $('neLon').value = point.longitude;
    }
    preview();
  };
  $('neLat').oninput = $('neLon').oninput = () => {
    $('neSpot').value = $('neLat').value === '' && $('neLon').value === '' ? '' : 'own';
    preview();
  };
  $('neStart').onchange = $('neLength').onchange = preview;
  preview();

  $('neBack').onclick = () => (event ? showEvent(event) : openEvents());
  $('neForm').onsubmit = async (e) => {
    e.preventDefault();
    const input = read(),
      wrong = core.problems(input);
    if (wrong.length) return ($('neProblem').textContent = wrong.join(' '));
    $('neSave').disabled = true;
    $('neProblem').textContent = 'Publishing…';
    try {
      const agent = await getAgent();
      if (!agent) throw new Error(online() ? 'Your sign-in has run out. Sign in again under Settings › Account & sharing.' : '');
      const made = event ? await core.updateEvent(agent, event, input) : await core.createEvent(agent, input);
      const written = { ...core.readEvent({ uri: made.uri, cid: made.cid, value: made.record }), host: getAccount()?.handle ?? null };
      if (!event) log({ type: 'eventHost', event: made.uri }).catch(() => {});
      showEvent(written, event ? 'Saved.' : 'Published. Share the link so people can find it.');
    } catch (error) {
      if ($('neProblem')) $('neProblem').textContent = explain(error);
      if ($('neSave')) $('neSave').disabled = false;
    }
  };
}

// ---- Telling Bluesky -------------------------------------------------------

function openPost(event) {
  style();
  const draft = [event.name, [event.startsAt != null && when(event), event.place?.name].filter(Boolean).join(' · '), 'Come and look at the sky with me.'].filter(Boolean).join('\n');
  ui().panel(
    'Post to Bluesky',
    '<form class="ne-form" id="nePostForm">' +
      `<label>Your post<textarea id="nePostText" maxlength="270">${safe(draft)}</textarea></label>` +
      '<p class="ui-note">Posts are public. A link to the event is added at the end, with a card showing its name.</p>' +
      '<p class="ui-note" id="nePostNote" role="status"></p>' +
      '<div class="row spread"><button type="button" id="neBack">Back</button><button class="primary" id="nePostSend">Post</button></div></form>',
    true,
    () => showEvent(event),
  );
  $('neBack').onclick = () => showEvent(event);
  $('nePostForm').onsubmit = async (e) => {
    e.preventDefault();
    $('nePostSend').disabled = true;
    $('nePostNote').textContent = 'Posting…';
    try {
      const agent = await getAgent();
      if (!agent) throw new Error(online() ? 'Your sign-in has run out. Sign in again under Settings › Account & sharing.' : '');
      // The link in the post is always the real app, never a development copy.
      await agent.post(core.buildPost($('nePostText').value, event));
      showEvent(event, 'Posted to Bluesky.');
    } catch (error) {
      if ($('nePostNote')) $('nePostNote').textContent = explain(error);
      if ($('nePostSend')) $('nePostSend').disabled = false;
    }
  };
}
