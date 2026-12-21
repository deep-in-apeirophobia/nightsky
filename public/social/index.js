// Entry point of the social layer. The app's inline script imports this
// lazily through its small `nightsky` hook; feature modules import from here.
// See README.md in this folder.

import { getAccount, getAgent, isCallback, restore } from './auth.js';
import { createStore, defaultBackend } from './store.js';
import { sync, syncEnabled } from './sync.js';

export { missingScopes, NSID, permits, prefs, SCOPE } from './config.js';
export { getAccount, getAgent, login, loginAvailable, logout } from './auth.js';
export { nightOf } from './store.js';
export { moonAt, moonStamp, moonView, nextPhase } from './moon.js';

// Feature modules, relative to this folder. Each is imported once the core is
// running and, if it exports init(), that is called with this module. Keep
// what loads here small: an init() registers sections and listeners, and the
// code that draws a page is imported when the page opens.
const FEATURES = ['./moonlog.js', './achievements.js', './events.js', './share.js'];

let storeReady, hook, pushTimer;

/** The on-device log (see store.js). Resolves to the same store every time. */
export const getStore = () => (storeReady ||= defaultBackend().then(createStore));

/**
 * The app's own UI: { $, panel, btn, icon, closePanel, esc, paths } and the
 * UI kit (heading, list, row, item, toggle, badges, stats, empty, note, link,
 * tabs, actions, toast). See the "UI kit" comment in index.html, or open the
 * app at #ui-kit.
 */
export const ui = () => hook.ui;

/** True while a toast would interrupt: a panel is open, or a challenge or tour stop is under way. */
export const busy = () => !!hook?.busy();

/** Opens a page of the settings hub by its section id. `arg` reaches render as hub.arg. */
export const openSettings = (id, arg) => hook.settings.open(id, arg);

/** Whether the person has turned on the social features, or is signed in. */
export const socialOn = () => hook.settings.on();
export const setSocial = (on) => hook.settings.set(on);

/** Resolves once every feature module has loaded and run its init(), or failed to. */
export let ready = Promise.resolve();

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
 * Adds a page to the settings hub, or supplies the page of an entry the hub
 * already lists ('account', 'achievements', 'moon', 'events', 'sharing').
 *   id        unique, letters and dashes. Also the link #settings/<id>
 *   render    (page, hub) => void | Promise, called each time the page opens.
 *             hub is { back, refresh, open, close, arg, account }; account is
 *             null when logged out
 * A new entry also takes title, icon, subtitle and visible (see
 * addSettingsSection in index.html). It goes under Account and stays hidden
 * until the social features are turned on, unless `visible` says otherwise.
 */
export function registerSection({ render, ...section }) {
  hook.settings.add({
    ...(hook.settings.has(section.id) ? {} : { group: 'Account', icon: 'star', title: section.id, social: true }),
    ...section,
    async render(page, hub) {
      try {
        await render(page, { ...hub, account: getAccount() });
      } catch (error) {
        console.warn('Nightsky: section', section.id, error);
        if (page.isConnected && !page.childElementCount)
          page.innerHTML = '<p role="status">Couldn’t show this part of Nightsky. Close it and try again.</p>';
      }
    },
  });
}

/** Opens Settings › Account & sharing. `message` is shown in its status line. */
export const openAccount = async (message = '') => openSettings('account', message ? { message } : undefined);

/** Opens the share sheet for 'tour', 'view' or 'photo' (see share.js). */
export const openShare = async (kind) => (await import('./share.js')).openShare(kind);

/** Called once by the hook in index.html. */
export function start(from) {
  if (hook) return;
  hook = from;
  hook.sink = (event) => log(event).catch((error) => console.warn('Nightsky: event not recorded', error));
  for (const event of hook.queue.splice(0)) hook.sink(event);

  // The account page is drawn by account.js, fetched when it is opened.
  registerSection({
    id: 'account',
    async render(page, hub) {
      const account = await import('./account.js');
      // The person may have moved on while it loaded.
      if (page.isConnected) account.render(page, hub);
    },
  });
  ready = Promise.allSettled(
    FEATURES.map((path) =>
      import(path)
        .then((feature) => feature.init?.(api))
        .catch((error) => console.warn('Nightsky: feature failed to load', path, error)),
    ),
  );

  // Only someone who has signed in before, or is on the way back from signing
  // in, pays for the OAuth library.
  const returning = isCallback();
  if (returning || getAccount())
    restore().then(({ error }) => {
      if (returning) openAccount(error ? 'Signing in didn’t finish. ' + (error.message || '') : 'You’re signed in.');
    });
  window.addEventListener('online', () => syncNow());
  window.addEventListener('nightsky:auth', (e) => e.detail && syncNow());
}

const api = { log, getStore, getAgent, getAccount, registerSection, openAccount, openSettings, socialOn, syncNow, ui, busy };
