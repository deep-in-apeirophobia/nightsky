// The on-device stargazing log. Works with or without an account.
//
// Schema 1. One event:
//   id      TID, unique, also the record key when synced
//   v       schema version (1)
//   type    'session' | 'star' | 'challenge' | 'tourStart' | 'tourEnd' | 'moon' | a feature's own
//   at      epoch milliseconds
//   tz      minutes east of UTC on the device at that moment
//   night   'YYYY-MM-DD', the local date the evening began (noon to noon)
//   synced  0 until the event is on the PDS, then 1
//   …       the type's own fields, see FIELDS below and README.md
//
// IndexedDB database "nightsky-social", version 1, object store "events"
// keyed by id. Falls back to the localStorage key "nightsky.social.events",
// then to memory. Nothing here imports a browser API at load, so Node can
// test it with the memory backend.

import { moonStamp } from './moon.js';
import { tid } from './tid.js';

export const SCHEMA = 1;

const flag = (v) => v === true;
const count = (v) => (Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
const text = (v) => String(v ?? '').slice(0, 120);
const moonOf = (_, event) => moonStamp(event.at);
// A tenth of a degree is about 11 km. Stored as strings because atproto
// records cannot hold floats.
const placeOf = (v) => {
  const lat = Number(v?.lat),
    lon = Number(v?.lon);
  if (!v || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
    return undefined;
  return { lat: lat.toFixed(1), lon: lon.toFixed(1) };
};

// The fields each built-in type keeps, and how each is cleaned. Anything else
// passed to add() for these types is dropped.
export const FIELDS = {
  session: { place: placeOf, moon: moonOf },
  star: {
    star: (v) => (Number.isInteger(v) ? v : undefined),
    target: (v) => (v == null ? undefined : text(v).slice(0, 40)),
    name: text,
    context: (v) => (['challenge', 'tour', 'sky'].includes(v) ? v : 'sky'),
    level: (v) => (Number.isInteger(v) ? v : undefined),
    hint: flag,
    pointer: flag,
    unaided: (_, event) => !flag(event.hint) && !flag(event.pointer),
  },
  challenge: { level: count, name: text, hints: count, unaided: (_, event) => !count(event.hints) },
  tourStart: { stops: count, pointer: flag },
  tourEnd: { stops: count, total: count, completed: flag, pointer: flag },
  moon: { moon: moonOf, note: (v) => (v == null ? undefined : text(v)) },
};
const RESERVED = ['id', 'v', 'type', 'at', 'tz', 'night', 'synced'];

/** The local night an instant belongs to: the date twelve hours earlier, so 1 am counts as the evening before. */
export function nightOf(at, tz = -new Date(at).getTimezoneOffset()) {
  return new Date(at + tz * 60000 - 43200000).toISOString().slice(0, 10);
}

function portable(value, path) {
  if (typeof value === 'number' && !Number.isInteger(value))
    throw new TypeError(`${path} is not a whole number. Round it or store it as a string: synced records cannot hold floats.`);
  if (value && typeof value === 'object')
    for (const [key, inner] of Object.entries(value)) portable(inner, path + '.' + key);
}

/** Turns what the app passed to log() into a stored event. Throws on a bad type or a float. */
export function normalise(input) {
  const { type } = input;
  if (typeof type !== 'string' || !/^[a-z][A-Za-z0-9]{0,39}$/.test(type)) throw new TypeError('Bad event type: ' + type);
  const at = Number.isFinite(input.at) ? Math.floor(input.at) : Date.now(),
    tz = Number.isInteger(input.tz) ? input.tz : -new Date(at).getTimezoneOffset();
  const event = { id: input.id || tid(at), v: SCHEMA, type, at, tz, night: nightOf(at, tz), synced: 0 };
  const source = { ...input, at };
  if (FIELDS[type]) {
    for (const [key, clean] of Object.entries(FIELDS[type])) {
      const value = clean(source[key], source);
      if (value !== undefined) event[key] = value;
    }
  } else {
    // A feature's own type keeps its fields as given.
    for (const [key, value] of Object.entries(input)) {
      if (RESERVED.includes(key) || value === undefined) continue;
      portable(value, key);
      event[key] = value;
    }
  }
  return event;
}

// ---- Backends: all(), put(events), remove(ids), clear() ----

export function memoryBackend(seed = []) {
  const rows = new Map(seed.map((e) => [e.id, e]));
  return {
    kind: 'memory',
    async all() {
      return [...rows.values()].map((e) => structuredClone(e));
    },
    async put(events) {
      for (const e of events) rows.set(e.id, structuredClone(e));
    },
    async remove(ids) {
      for (const id of ids) rows.delete(id);
    },
    async clear() {
      rows.clear();
    },
  };
}

const LOCAL_KEY = 'nightsky.social.events',
  LOCAL_LIMIT = 3000;
export function localBackend(storage = globalThis.localStorage) {
  const read = () => {
    try {
      const rows = JSON.parse(storage.getItem(LOCAL_KEY));
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  };
  // Keeps the newest when the quota is small.
  const write = (rows) => storage.setItem(LOCAL_KEY, JSON.stringify(rows.slice(-LOCAL_LIMIT)));
  return {
    kind: 'localStorage',
    async all() {
      return read();
    },
    async put(events) {
      const rows = new Map(read().map((e) => [e.id, e]));
      for (const e of events) rows.set(e.id, e);
      write([...rows.values()].sort((a, b) => a.at - b.at));
    },
    async remove(ids) {
      write(read().filter((e) => !ids.includes(e.id)));
    },
    async clear() {
      storage.removeItem(LOCAL_KEY);
    },
  };
}

const request = (r) => new Promise((ok, fail) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => fail(r.error))));
export async function idbBackend(name = 'nightsky-social') {
  const open = indexedDB.open(name, 1);
  open.onupgradeneeded = () => {
    const events = open.result.createObjectStore('events', { keyPath: 'id' });
    events.createIndex('type', 'type');
    events.createIndex('night', 'night');
  };
  open.onblocked = () => open.onerror?.();
  const db = await request(open);
  db.onversionchange = () => db.close();
  const run = (mode, work) =>
    new Promise((ok, fail) => {
      const tx = db.transaction('events', mode),
        result = work(tx.objectStore('events'));
      tx.oncomplete = () => ok(result?.result);
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  return {
    kind: 'indexedDB',
    all: () => run('readonly', (s) => s.getAll()),
    put: (events) => run('readwrite', (s) => events.forEach((e) => s.put(e))),
    remove: (ids) => run('readwrite', (s) => ids.forEach((id) => s.delete(id))),
    clear: () => run('readwrite', (s) => s.clear()),
  };
}

/** IndexedDB if it opens, else localStorage, else memory (private windows, old browsers). */
export async function defaultBackend() {
  try {
    if (globalThis.indexedDB) return await idbBackend();
  } catch {}
  try {
    localStorage.setItem(LOCAL_KEY + '.probe', '1');
    localStorage.removeItem(LOCAL_KEY + '.probe');
    return localBackend();
  } catch {}
  return memoryBackend();
}

// ---- The store ----

/**
 * filter: { type, night, since, until, synced, where }
 *   type    a type or an array of types
 *   night   'YYYY-MM-DD'
 *   since   epoch ms, inclusive       until   epoch ms, exclusive
 *   synced  true or false
 *   where   (event) => boolean
 */
function matcher({ type, night, since, until, synced, where } = {}) {
  const types = type == null ? null : [].concat(type);
  return (e) =>
    (!types || types.includes(e.type)) &&
    (night == null || e.night === night) &&
    (since == null || e.at >= since) &&
    (until == null || e.at < until) &&
    (synced == null || !!e.synced === synced) &&
    (!where || where(e));
}

export function createStore(backend = memoryBackend()) {
  const store = {
    backend: backend.kind,

    /** Records a new event and returns it as stored. */
    async add(input) {
      const event = normalise(input);
      await backend.put([event]);
      return event;
    },
    /** Writes events exactly as given, replacing any with the same id. For sync and imports. */
    put: (events) => backend.put([].concat(events)),

    /** Events matching the filter, oldest first. */
    async query(filter) {
      return (await backend.all()).filter(matcher(filter)).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    },
    all: () => store.query(),
    byType: (type, filter) => store.query({ ...filter, type }),
    byNight: (night, filter) => store.query({ ...filter, night }),
    /** Tonight's events, by this device's clock. */
    tonight: (filter) => store.query({ ...filter, night: nightOf(Date.now()) }),
    async get(id) {
      return (await backend.all()).find((e) => e.id === id) ?? null;
    },
    async count(filter) {
      return (await store.query(filter)).length;
    },
    /** Every night with a matching event, oldest first, no repeats: ['2026-12-18', '2026-12-19']. */
    async nights(filter) {
      return [...new Set((await store.query(filter)).map((e) => e.night))].sort();
    },
    /** The newest matching event, or null. */
    async latest(filter) {
      return (await store.query(filter)).at(-1) ?? null;
    },

    async markSynced(ids, synced = 1) {
      const wanted = new Set(ids),
        rows = (await backend.all()).filter((e) => wanted.has(e.id));
      for (const e of rows) e.synced = synced;
      if (rows.length) await backend.put(rows);
    },
    remove: (ids) => backend.remove([].concat(ids)),
    clear: () => backend.clear(),
  };
  return store;
}
