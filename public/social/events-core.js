// Stargazing events: the parts with no DOM in them, so they run in Node.
//
// Events are `community.lexicon.calendar.event` records and replies are
// `community.lexicon.calendar.rsvp` records, the shared calendar lexicons
// (https://github.com/lexicon-community/lexicon) that Smoke Signal and others
// read and write. Nothing Nightsky-specific is stored: the sky for an event is
// worked out again from its time and place wherever it is shown.

import { moonAt, moonEquatorial, sunLongitude } from './moon.js';
import { tid } from './tid.js';

export const EVENT = 'community.lexicon.calendar.event';
export const RSVP = 'community.lexicon.calendar.rsvp';
export const GEO = 'community.lexicon.location.geo';
export const ADDRESS = 'community.lexicon.location.address';
export const APP = 'https://nightsky.atrin.dev/';
// Counts the records that point at an event. A public index of the network
// (https://constellation.microcosm.blue), asked without credentials.
export const BACKLINKS = 'https://constellation.microcosm.blue';

export const NAME_MAX = 200;
export const TEXT_MAX = 3000;
const DEFAULT_LENGTH = 120; // minutes, for a record with no end
const MINUTE = 60000,
  HOUR = 3600000;

// ---- Addresses -------------------------------------------------------------

const DID = /^did:(plc:[a-z2-7]{24}|web:[a-zA-Z0-9.-]+(%3A\d+)?)$/;
const RKEY = /^[A-Za-z0-9._~:-]{1,512}$/;

/** Splits an at:// address into { did, collection, rkey }, or returns null. Only DIDs are accepted, not handles. */
export function parseAtUri(text) {
  const match = /^at:\/\/([^/?#]+)\/([^/?#]+)\/([^/?#]+)$/.exec(String(text ?? '').trim());
  if (!match) return null;
  const [, did, collection, rkey] = match;
  if (!DID.test(did) || !/^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z][a-zA-Z0-9-]*){2,}$/.test(collection)) return null;
  if (!RKEY.test(rkey) || rkey === '.' || rkey === '..') return null;
  return { did, collection, rkey };
}

export const atUri = (did, collection, rkey) => `at://${did}/${collection}/${rkey}`;

/** The link into the app for an event. */
export const eventLink = (uri, base = APP) => base.replace(/#.*$/, '') + '#event=' + encodeURIComponent(uri);

/**
 * The event address in a location hash (`#event=at%3A%2F%2F…`), a whole
 * Nightsky link, or a bare at:// address. Returns the at:// address, or null
 * when it is not an event.
 */
export function eventFromHash(text) {
  let value = String(text ?? '').trim();
  const at = value.indexOf('#event=');
  if (at >= 0) value = value.slice(at + 7);
  else if (value.startsWith('event=')) value = value.slice(6);
  try {
    if (/%/.test(value)) value = decodeURIComponent(value);
  } catch {
    return null;
  }
  const parts = parseAtUri(value);
  return parts && parts.collection === EVENT ? atUri(parts.did, parts.collection, parts.rkey) : null;
}

// ---- Records ---------------------------------------------------------------

const clip = (text, max) => {
  const letters = [...String(text ?? '').trim()];
  return letters.length > max ? letters.slice(0, max - 1).join('').trimEnd() + '…' : letters.join('');
};
const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

/**
 * Coordinates as they are published: rounded to 0.1° (about 11 km) and held
 * as strings, since atproto records cannot hold floats. Null when either
 * number is missing or off the globe.
 */
export function coarse(lat, lon) {
  if (lat === '' || lon === '' || lat == null || lon == null) return null;
  lat = Number(lat);
  lon = Number(lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const tidy = (n) => (Math.round(n * 10) / 10 || 0).toFixed(1);
  return { latitude: tidy(lat), longitude: tidy(lon) };
}

// The lexicon has nowhere for "what to look for", nor for a place that is only
// a name (an address needs a country, a geo needs coordinates). Both go in the
// description as labelled lines, where every other calendar app shows them.
const WHERE = 'Where: ',
  LOOK = 'Look for: ';

export function joinDescription({ description, lookFor, where }) {
  return clip(
    [where && WHERE + oneLine(where), String(description ?? '').trim(), lookFor && LOOK + oneLine(lookFor)].filter(Boolean).join('\n\n'),
    TEXT_MAX,
  );
}

export function splitDescription(text) {
  const out = { description: '', lookFor: '', where: '' },
    rest = [];
  for (const block of String(text ?? '').split(/\n{2,}/)) {
    if (!out.where && !rest.length && block.startsWith(WHERE) && !block.includes('\n')) out.where = block.slice(WHERE.length).trim();
    else rest.push(block);
  }
  if (rest.length && rest.at(-1).startsWith(LOOK) && !rest.at(-1).includes('\n')) out.lookFor = rest.pop().slice(LOOK.length).trim();
  out.description = rest.join('\n\n').trim();
  return out;
}

/**
 * Checks what the form collected. Returns a list of problems, empty when the
 * event can be published.
 */
export function problems(input) {
  const found = [];
  if (!oneLine(input.name)) found.push('Give the event a name.');
  const start = Number(input.startsAt);
  if (!Number.isFinite(start)) found.push('Choose a date and time.');
  const length = Number(input.minutes);
  if (!Number.isInteger(length) || length < 15 || length > 24 * 60) found.push('Choose how long it lasts.');
  if (!oneLine(input.place)) found.push('Say where to meet.');
  const half = (input.lat === '' || input.lat == null) !== (input.lon === '' || input.lon == null);
  if (half || ((input.lat ?? '') !== '' && !coarse(input.lat, input.lon))) found.push('Coordinates need a latitude from -90 to 90 and a longitude from -180 to 180, or leave both empty.');
  return found;
}

/**
 * Builds a community.lexicon.calendar.event record.
 *
 *   name, description, lookFor   text
 *   startsAt                     epoch milliseconds
 *   minutes                      length of the event
 *   place                        where to meet, in words
 *   lat, lon                     optional; published rounded to 0.1°
 *   uri                          the record's own at:// address, for the link back to Nightsky
 *   status                       a status token, default "scheduled"
 *   previous                     the record being edited: its createdAt and any fields
 *                                another app added are kept
 */
export function buildEvent(input, now = Date.now()) {
  const point = coarse(input.lat, input.lon),
    place = clip(oneLine(input.place), NAME_MAX),
    start = Number(input.startsAt),
    link = input.uri && eventLink(input.uri),
    previous = input.previous && typeof input.previous === 'object' ? input.previous : {},
    description = joinDescription({ description: input.description, lookFor: input.lookFor, where: point ? '' : place });
  const record = {
    ...previous,
    $type: EVENT,
    name: clip(oneLine(input.name), NAME_MAX),
    createdAt: typeof previous.createdAt === 'string' ? previous.createdAt : new Date(now).toISOString(),
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + Number(input.minutes) * MINUTE).toISOString(),
    mode: EVENT + '#inperson',
    status: EVENT + '#' + (input.status || 'scheduled'),
  };
  if (description) record.description = description;
  else delete record.description;
  if (point) record.locations = [{ $type: GEO, ...point, name: place }];
  else delete record.locations;
  // Links other apps added stay; ours is replaced, not repeated.
  const others = (Array.isArray(previous.uris) ? previous.uris : []).filter((u) => u && typeof u.uri === 'string' && !u.uri.startsWith(APP));
  record.uris = [...others, ...(link ? [{ uri: link, name: 'Sky for this event on Nightsky' }] : [])];
  if (!record.uris.length) delete record.uris;
  return record;
}

export const RSVP_STATES = ['going', 'interested', 'notgoing'];

/** Builds a community.lexicon.calendar.rsvp record for an event's { uri, cid }. */
export function buildRsvp(subject, status = 'going', previous = {}) {
  if (!RSVP_STATES.includes(status)) throw new Error('Unknown reply: ' + status);
  if (!parseAtUri(subject?.uri) || !subject.cid) throw new Error('An RSVP needs the event’s address and version.');
  return { ...previous, $type: RSVP, subject: { uri: subject.uri, cid: subject.cid }, status: RSVP + '#' + status };
}

const token = (value, fallback) => (typeof value === 'string' && value ? value.slice(value.lastIndexOf('#') + 1) : fallback);
const time = (value) => {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
};

// Records in the wild vary: older ones hold `lat`/`lon` numbers and `type`
// instead of `$type`, and an address may be all there is.
function readPlace(locations) {
  for (const spot of Array.isArray(locations) ? locations : []) {
    if (!spot || typeof spot !== 'object') continue;
    const lat = Number(spot.latitude ?? spot.lat),
      lon = Number(spot.longitude ?? spot.lon),
      has = (spot.latitude ?? spot.lat) != null && (spot.longitude ?? spot.lon) != null;
    const name = oneLine(spot.name || spot.description || [spot.street, spot.locality, spot.region, spot.country].filter(Boolean).join(', '));
    if (has && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { name, lat, lon };
    if (name) return { name, lat: null, lon: null };
  }
  return null;
}

/**
 * Turns a record from anyone's repository into what the app shows. Tolerant:
 * a field that is missing or malformed becomes null or ''. Returns null when
 * the value is not an event at all.
 */
export function readEvent({ uri, cid, value }) {
  const parts = parseAtUri(uri);
  if (!parts || !value || typeof value !== 'object' || typeof value.name !== 'string') return null;
  const text = splitDescription(typeof value.description === 'string' ? value.description : ''),
    place = readPlace(value.locations) || (text.where ? { name: text.where, lat: null, lon: null } : null),
    startsAt = time(value.startsAt);
  return {
    uri,
    cid: cid || null,
    did: parts.did,
    rkey: parts.rkey,
    name: oneLine(value.name),
    description: text.description,
    lookFor: text.lookFor,
    startsAt,
    endsAt: time(value.endsAt),
    minutes: startsAt != null && time(value.endsAt) > startsAt ? Math.round((time(value.endsAt) - startsAt) / MINUTE) : null,
    mode: token(value.mode, 'inperson'),
    status: token(value.status, 'scheduled'),
    place,
    links: (Array.isArray(value.uris) ? value.uris : [])
      .filter((u) => u && typeof u.uri === 'string' && /^https:\/\//.test(u.uri) && !u.uri.startsWith(APP))
      .map((u) => ({ uri: u.uri, name: oneLine(u.name) || u.uri })),
    value,
  };
}

/** The reply in an RSVP record: { uri (of the event), status } or null. */
export function readRsvp(value) {
  const uri = value?.subject?.uri,
    status = token(value?.status, 'going');
  return parseAtUri(uri)?.collection === EVENT && RSVP_STATES.includes(status) ? { uri, status } : null;
}

// ---- Calendar file ---------------------------------------------------------

const icsText = (text) =>
  String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/([;,])/g, '\\$1');
const icsTime = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
// Lines are at most 75 octets; a continuation starts with a space.
function fold(line) {
  const bytes = new TextEncoder(),
    out = [];
  let current = '',
    size = 0;
  for (const letter of line) {
    const width = bytes.encode(letter).length;
    if (size + width > (out.length ? 74 : 75)) {
      out.push(current);
      current = '';
      size = 0;
    }
    current += letter;
    size += width;
  }
  out.push(current);
  return out.join('\r\n ');
}

/**
 * An iCalendar file for an event (from readEvent). Times are written in UTC,
 * which every calendar turns into the reader's own zone, so the file is right
 * wherever it is opened. Returns null when the event has no start.
 */
export function toICS(event, now = Date.now()) {
  if (event.startsAt == null) return null;
  const end = event.endsAt > event.startsAt ? event.endsAt : event.startsAt + DEFAULT_LENGTH * MINUTE,
    link = eventLink(event.uri),
    notes = [event.description, event.lookFor && LOOK + event.lookFor, link].filter(Boolean).join('\n\n');
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Nightsky//Stargazing events//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      'UID:' + icsText(event.uri),
      'DTSTAMP:' + icsTime(now),
      'DTSTART:' + icsTime(event.startsAt),
      'DTEND:' + icsTime(end),
      'SUMMARY:' + icsText(event.name),
      'DESCRIPTION:' + icsText(notes),
      event.place?.name && 'LOCATION:' + icsText(event.place.name),
      event.place?.lat != null && `GEO:${event.place.lat};${event.place.lon}`,
      'URL:' + link,
      'STATUS:' + ({ cancelled: 'CANCELLED', planned: 'TENTATIVE', postponed: 'TENTATIVE' }[event.status] || 'CONFIRMED'),
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .filter(Boolean)
      .map(fold)
      .join('\r\n') + '\r\n'
  );
}

// ---- A Bluesky post --------------------------------------------------------

/**
 * The pieces of an app.bsky.feed.post announcing an event: the person's own
 * words, then a short link whose facet carries the full address, and a link
 * card. Facet positions are UTF-8 byte offsets.
 */
export function buildPost(text, event, link = eventLink(event.uri)) {
  const shown = 'nightsky.atrin.dev/#event',
    body = clip(text, 300 - [...shown].length - 2),
    whole = (body ? body + '\n\n' : '') + shown,
    bytes = (s) => new TextEncoder().encode(s).length,
    byteStart = bytes(whole) - bytes(shown);
  return {
    text: whole,
    facets: [{ index: { byteStart, byteEnd: bytes(whole) }, features: [{ $type: 'app.bsky.richtext.facet#link', uri: link }] }],
    embed: {
      $type: 'app.bsky.embed.external',
      external: { uri: link, title: clip(event.name, 120), description: clip(event.place?.name ? 'Stargazing at ' + event.place.name : 'A stargazing event', 200) },
    },
  };
}

// ---- The sky ---------------------------------------------------------------

const D = Math.PI / 180,
  sin = (deg) => Math.sin(deg * D),
  cos = (deg) => Math.cos(deg * D);
const days = (ms) => ms / 86400000 - 10957.5;
// Height above the horizon, in degrees, of a point at ra (degrees) and dec.
function altitude(ms, lat, lon, ra, dec) {
  const hour = 280.46061837 + 360.98564736629 * days(ms) + lon - ra;
  return Math.asin(Math.min(1, Math.max(-1, sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(hour)))) / D;
}
function azimuth(ms, lat, lon, ra, dec) {
  const hour = 280.46061837 + 360.98564736629 * days(ms) + lon - ra;
  const east = -cos(dec) * sin(hour),
    north = cos(lat) * sin(dec) - sin(lat) * cos(dec) * cos(hour);
  return ((Math.atan2(east, north) / D) % 360 + 360) % 360;
}

/** The Sun's height in degrees. The same series the app's tour uses. */
export function sunAltitude(ms, lat, lon) {
  const l = sunLongitude(ms),
    tilt = 23.439;
  return altitude(ms, lat, lon, Math.atan2(cos(tilt) * sin(l), cos(l)) / D, Math.asin(sin(tilt) * sin(l)) / D);
}

/** The Moon's height and compass bearing in degrees, seen from the centre of the Earth (within a degree of the real thing). */
export function moonPosition(ms, lat, lon) {
  const { ra, dec } = moonEquatorial(ms);
  return { alt: altitude(ms, lat, lon, ra * 15, dec), az: azimuth(ms, lat, lon, ra * 15, dec) };
}

// Every time `height(ms)` crosses zero between two times, to the nearest minute.
function crossings(height, from, to, step = 10 * MINUTE) {
  const found = [];
  let before = height(from);
  for (let t = from + step; t <= to; t += step) {
    const after = height(t);
    if (before < 0 !== after < 0) {
      let low = t - step,
        high = t;
      while (high - low > 30000) {
        const middle = (low + high) / 2;
        if (height(middle) < 0 === before < 0) low = middle;
        else high = middle;
      }
      found.push({ at: Math.round(high / MINUTE) * MINUTE, rising: after >= 0 });
    }
    before = after;
  }
  return found;
}

// The Sun this far below the horizon is what the tour calls dark enough.
export const DARK = -10;
const SUNSET = -0.833;

/**
 * When it gets dark around an event's start, at a place.
 *
 *   state     'night' (dark at the start), 'evening' (gets dark later),
 *             'light' (never dark that day: high-latitude summer),
 *             'dark' (never light that day: polar night)
 *   sunset    epoch ms of the sunset before that darkness, or null
 *   dark      epoch ms when the Sun passes 10° below the horizon, or null
 *   light     epoch ms when that darkness ends, or null
 *   wait      minutes from the start until it is dark; 0 when it already is
 */
export function darkness(start, lat, lon) {
  const deep = (ms) => sunAltitude(ms, lat, lon) - DARK,
    isDark = deep(start) < 0,
    marks = crossings(deep, start - 24 * HOUR, start + 24 * HOUR);
  const out = { state: isDark ? 'night' : 'evening', sunset: null, dark: null, light: null, wait: 0 };
  if (!marks.length) return { ...out, state: isDark ? 'dark' : 'light', wait: isDark ? 0 : null };
  const falls = marks.filter((m) => !m.rising);
  out.dark = (isDark ? falls.filter((m) => m.at <= start).at(-1) : falls.find((m) => m.at > start))?.at ?? null;
  if (out.dark == null && !isDark) return { ...out, state: 'light', wait: null };
  out.light = marks.find((m) => m.rising && m.at > (out.dark ?? start))?.at ?? null;
  out.wait = isDark ? 0 : Math.round((out.dark - start) / MINUTE);
  if (out.dark != null)
    out.sunset =
      crossings((ms) => sunAltitude(ms, lat, lon) - SUNSET, out.dark - 12 * HOUR, out.dark)
        .filter((m) => !m.rising)
        .at(-1)?.at ?? null;
  return out;
}

// Near enough to full that the Moon washes out the fainter stars.
export const BRIGHT_MOON = 0.85;

/**
 * The Moon for an event. Phase and lit fraction need no place; with a place
 * it also says whether the Moon is up.
 *
 *   name, lit (percent), illumination (0–1), nearFull
 *   up        up at the start (null without a place)
 *   rise, set the next rise and set after the start, epoch ms or null
 *   during    above the horizon at some point between start and end
 */
export function moonFor(start, end, lat, lon) {
  const middle = moonAt((start + Math.max(end, start)) / 2),
    out = { name: middle.name, illumination: middle.illumination, lit: Math.round(middle.illumination * 100), nearFull: middle.illumination >= BRIGHT_MOON, up: null, rise: null, set: null, during: null };
  if (lat == null || lon == null) return out;
  // 0.125° allows for refraction, the Moon's size and its parallax.
  const height = (ms) => moonPosition(ms, lat, lon).alt - 0.125,
    marks = crossings(height, start, Math.max(end, start) + 25 * HOUR);
  out.up = height(start) >= 0;
  out.rise = marks.find((m) => m.rising)?.at ?? null;
  out.set = marks.find((m) => !m.rising)?.at ?? null;
  out.during = out.up || (out.rise != null && out.rise < end);
  return out;
}

// ---- Reading public records ------------------------------------------------

const pdsCache = new Map();
async function getJson(url, fetcher) {
  const response = await fetcher(url, { headers: { accept: 'application/json' }, signal: globalThis.AbortSignal?.timeout?.(12000) });
  if (!response.ok) throw Object.assign(new Error('HTTP ' + response.status), { status: response.status });
  return response.json();
}

/** Where a DID document lives: plc.directory, or the site itself for did:web. */
export function didDocumentUrl(did) {
  if (did.startsWith('did:plc:')) return 'https://plc.directory/' + did;
  if (did.startsWith('did:web:')) return 'https://' + decodeURIComponent(did.slice(8)) + '/.well-known/did.json';
  return null;
}

/** The PDS address and handle in a DID document: { pds, handle }. pds is null unless it is https. */
export function readDidDocument(doc) {
  const service = (Array.isArray(doc?.service) ? doc.service : []).find(
    (s) => typeof s?.id === 'string' && s.id.endsWith('#atproto_pds') && typeof s.serviceEndpoint === 'string',
  );
  let pds = null;
  try {
    const url = new URL(service.serviceEndpoint);
    if (url.protocol === 'https:') pds = url.origin;
  } catch {}
  const aka = (Array.isArray(doc?.alsoKnownAs) ? doc.alsoKnownAs : []).find((a) => typeof a === 'string' && a.startsWith('at://'));
  return { pds, handle: aka ? aka.slice(5) : null };
}

/** Finds an account's PDS and handle from its DID. No credentials. */
export function resolveDid(did, fetcher = fetch) {
  if (pdsCache.has(did)) return pdsCache.get(did);
  const url = DID.test(did) && didDocumentUrl(did);
  const found = (async () => {
    if (!url) throw new Error('Not an account this app can look up.');
    const who = readDidDocument(await getJson(url, fetcher));
    if (!who.pds) throw new Error('That account has no data server listed.');
    return who;
  })();
  pdsCache.set(did, found);
  found.catch(() => pdsCache.delete(did));
  return found;
}

/** Reads one event from its owner's PDS, logged in or not. Resolves to readEvent()'s shape plus `host`. */
export async function fetchEvent(uri, fetcher = fetch) {
  const parts = parseAtUri(uri);
  if (!parts || parts.collection !== EVENT) throw new Error('That isn’t an event address.');
  const who = await resolveDid(parts.did, fetcher),
    record = await getJson(`${who.pds}/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(parts.did)}&collection=${EVENT}&rkey=${encodeURIComponent(parts.rkey)}`, fetcher),
    event = readEvent({ uri, cid: record.cid, value: record.value });
  if (!event) throw new Error('That record isn’t an event.');
  return { ...event, host: who.handle };
}

/** Lists a collection in someone's repository, newest first. Resolves to [{ uri, cid, value }]. */
export async function listPublic(did, collection, limit = 50, fetcher = fetch) {
  const who = await resolveDid(did, fetcher),
    data = await getJson(`${who.pds}/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(did)}&collection=${collection}&limit=${limit}`, fetcher);
  return Array.isArray(data.records) ? data.records : [];
}

/** How many accounts have replied to an event, from the backlink index. Resolves to a number, or null when it cannot be asked. */
export async function replyCount(uri, fetcher = fetch) {
  try {
    const data = await getJson(`${BACKLINKS}/links/count/distinct-dids?target=${encodeURIComponent(uri)}&collection=${RSVP}&path=.subject.uri`, fetcher);
    return Number.isInteger(data.total) ? data.total : null;
  } catch {
    return null;
  }
}

// ---- Writing, with a signed-in agent ---------------------------------------

/** Whether the granted OAuth scope covers a collection. Unknown scope counts as yes; the PDS has the last word. */
export function allowed(scope, collection) {
  if (!scope) return true;
  const granted = scope.split(/\s+/);
  return granted.includes('transition:generic') || granted.some((s) => s === 'repo:*' || s.split('?')[0] === 'repo:' + collection);
}

const repo = (agent) => agent.com.atproto.repo;

/** Publishes a new event. Resolves to { uri, cid, record }. */
export async function createEvent(agent, input, now = Date.now()) {
  const rkey = tid(now),
    uri = atUri(agent.assertDid, EVENT, rkey),
    record = buildEvent({ ...input, uri }, now),
    { data } = await repo(agent).createRecord({ repo: agent.assertDid, collection: EVENT, rkey, record });
  return { uri, cid: data.cid, record };
}

/** Rewrites an event of your own: new details, or a new status such as 'cancelled'. */
export async function updateEvent(agent, event, input) {
  if (event.did !== agent.assertDid) throw new Error('Only the host can change an event.');
  const record = buildEvent({ ...input, uri: event.uri, previous: event.value }),
    { data } = await repo(agent).putRecord({ repo: agent.assertDid, collection: EVENT, rkey: event.rkey, record });
  return { uri: event.uri, cid: data.cid, record };
}

export async function deleteEvent(agent, event) {
  if (event.did !== agent.assertDid) throw new Error('Only the host can delete an event.');
  await repo(agent).deleteRecord({ repo: agent.assertDid, collection: EVENT, rkey: event.rkey });
}

/** Every reply in the signed-in account's repository: [{ rkey, uri, status, value }]. */
export async function myRsvps(agent, pages = 5) {
  const found = [];
  let cursor;
  for (let i = 0; i < pages; i++) {
    const { data } = await repo(agent).listRecords({ repo: agent.assertDid, collection: RSVP, limit: 100, cursor });
    for (const { uri, value } of data.records) {
      const reply = readRsvp(value);
      if (reply) found.push({ rkey: parseAtUri(uri).rkey, ...reply, value });
    }
    if (!(cursor = data.cursor) || data.records.length < 100) break;
  }
  return found;
}

/**
 * Says whether you are going. One reply per event: an earlier one is
 * rewritten in place, so changing your mind leaves no second record.
 */
export async function setRsvp(agent, event, status, now = Date.now()) {
  const earlier = (await myRsvps(agent)).find((r) => r.uri === event.uri),
    record = buildRsvp(event, status, earlier?.value),
    rkey = earlier?.rkey ?? tid(now);
  await repo(agent).putRecord({ repo: agent.assertDid, collection: RSVP, rkey, record });
  return { rkey, record };
}
