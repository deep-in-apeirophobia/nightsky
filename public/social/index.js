// Entry point of the social layer. The app's inline script imports this
// lazily through its small `nightsky` hook; feature modules import from here.
// See README.md in this folder.

import { getAccount, getAgent, isCallback, restore } from './auth.js';
import { createStore, defaultBackend } from './store.js';
import { sync, syncEnabled } from './sync.js';

export { NSID, prefs, SCOPE } from './config.js';
export { getAccount, getAgent, login, loginAvailable, logout } from './auth.js';
export { nightOf } from './store.js';
export { moonAt, moonStamp, moonView, nextPhase } from './moon.js';

// Feature modules, relative to this folder. Each is imported once the core is
// running and, if it exports init(), that is called with this module.
const FEATURES = ['./moonlog.js', './achievements.js', './events.js', './share.js'];

let storeReady, hook, pushTimer;
const registered = [];

/** The on-device log (see store.js). Resolves to the same store every time. */
export const getStore = () => (storeReady ||= defaultBackend().then(createStore));

/** The app's own UI helpers: { $, panel, btn, icon, closePanel }. */
export const ui = () => hook.ui;

/**
 * Records an event, announces it as a `nightsky:activity` DOM event on
 * window (detail: the stored event) and queues a sync. Resolves to the
 * stored event. The app calls this through `nightsky.log()`.
 */
export async function log(input) {
  const event = await (await getStore()).add(input);
  window.dispatchEvent(new CustomEvent('nightsky:activity', { detail: event }));
  if (syncEnabled()) {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => syncNow({ pull: false }), 5000);
  }
  return event;
}

/** Syncs now if signed in with sync on; otherwise resolves to null. */
export const syncNow = async (options) => sync(await getStore(), options);

/**
 * Adds a section to the Account panel.
 *   id      unique, letters and dashes
 *   title   heading text
 *   order   lower comes first (default 100)
 *   render  (element, { account }) => void | Promise, called each time the
 *           panel opens; account is null when logged out
 */
export function registerSection(section) {
  const at = registered.findIndex((s) => s.id === section.id);
  if (at >= 0) registered.splice(at, 1);
  registered.push({ order: 100, ...section });
}
export const sections = () => [...registered].sort((a, b) => a.order - b.order);

/** Opens the Account panel. */
export const openAccount = async (message) => (await import('./account.js')).openAccount(message);

/** Opens the share sheet for 'tour', 'view' or 'photo' (see share.js). */
export const openShare = async (kind) => (await import('./share.js')).openShare(kind);

/** Called once by the hook in index.html. */
export function start(from) {
  if (hook) return;
  hook = from;
  hook.sink = (event) => log(event).catch((error) => console.warn('Nightsky: event not recorded', error));
  for (const event of hook.queue.splice(0)) hook.sink(event);

  for (const path of FEATURES)
    import(path)
      .then((feature) => feature.init?.(api))
      .catch((error) => console.warn('Nightsky: feature failed to load', path, error));

  // Only someone who has signed in before, or is on the way back from signing
  // in, pays for the OAuth library.
  const returning = isCallback();
  if (returning || getAccount())
    restore().then(({ error }) => {
      if (returning) openAccount(error ? 'Signing in didn’t finish. ' + (error.message || '') : '');
    });
  window.addEventListener('online', () => syncNow());
  window.addEventListener('nightsky:auth', (e) => e.detail && syncNow());
}

const api = { log, getStore, getAgent, getAccount, registerSection, openAccount, syncNow, ui };
