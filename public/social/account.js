// Settings › Account & sharing: the switch that turns the social features
// on, signing in and out, the two sync switches, and deleting what was
// synced. Drawn with the app's UI kit; fetched when the page is opened.

import { getAccount, login, loginAvailable, logout } from './auth.js';
import { missingScopes, prefs } from './config.js';
import { getAgent, getStore, openSettings, setSocial, socialOn, syncNow, ui } from './index.js';
import { idle, replace } from './sync.js';

const SYNC_NOTE = 'Copies what you found and when to your account’s repository, which anyone can read, and brings it back on your other devices.';
const PLACE_NOTE = 'Adds where you were, rounded to about 11 km, to each synced visit. Off, your location never leaves this device.';
const PAGE = '#settingsPage[data-section="account"]';

function switches(syncOn, placeOn) {
  const { list, toggle } = ui();
  return list(
    [
      toggle({ id: 'accountSync', icon: 'reset', title: 'Sync my stargazing log', subtitle: SYNC_NOTE, on: syncOn }),
      toggle({ id: 'accountPlace', icon: 'pin', title: 'Share approximate location', subtitle: PLACE_NOTE, on: placeOn }),
    ],
    'Sync',
  );
}

function syncLine() {
  const last = prefs.get('lastSync');
  if (!prefs.get('sync', false)) return 'Sync is off. Your log stays on this device.';
  if (!last) return 'Not synced yet.';
  if (last.error) return 'Last sync failed: ' + last.error;
  return 'Synced at ' + new Date(last.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.';
}

/** Draws the page. hub.arg.message, when given, is shown in its status line. */
export function render(page, hub) {
  const { $, actions, btn, heading, item, link, list, note, toggle } = ui(),
    account = getAccount(),
    on = socialOn(),
    message = hub.arg?.message || '',
    // On by default, and shown before signing in so it is a choice.
    syncOn = prefs.get('sync', !account),
    placeOn = prefs.get('shareLocation', false),
    say = (text) => $('accountNote') && ($('accountNote').textContent = text);

  if (account) {
    const missing = missingScopes(account.scope);
    page.innerHTML =
      list(item({ icon: 'person', title: account.handle ? '@' + account.handle : account.did, subtitle: 'Signed in' }), 'Account') +
      (missing.length
        ? '<div class="notice"><p><b>Sign in again to use everything.</b> Nightsky has gained features since you signed in, and your account hasn’t been asked to allow them yet. Sign out, then sign in.</p></div>'
        : '') +
      switches(syncOn, placeOn) +
      note(message || syncLine(), 'accountNote') +
      actions([btn('accountOut', 'Sign out'), btn('accountNow', 'Sync now', 'primary')]) +
      note('Signing out leaves your log on this device.') +
      link({ id: 'accountErase', label: 'Delete my Nightsky data from Bluesky…', danger: true });
    $('accountNow').hidden = !syncOn;
    $('accountSync').onchange = (e) => {
      prefs.set('sync', e.target.checked);
      $('accountNow').hidden = !e.target.checked;
      say(e.target.checked ? 'Syncing…' : 'Sync is off. Your log stays on this device.');
      if (e.target.checked) syncNow();
    };
    $('accountPlace').onchange = async (e) => {
      prefs.set('shareLocation', e.target.checked);
      await replace(await getStore());
      if (prefs.get('sync', false)) syncNow();
    };
    $('accountNow').onclick = () => {
      say('Syncing…');
      syncNow();
    };
    $('accountOut').onclick = async () => {
      $('accountOut').disabled = true;
      await logout();
    };
    $('accountErase').onclick = () => renderErase(page, hub, account);
    return;
  }

  page.innerHTML =
    '<p>Optional. Everything in Nightsky works without an account, and nothing here leaves this device until you sign in.</p>' +
    list(toggle({ id: 'socialOn', icon: 'share', title: 'Sharing features', subtitle: 'Adds Achievements, Moon, Events and Sharing to Settings', on }), 'Sharing features') +
    (on
      ? heading('Bluesky account') +
        '<p>Signing in with Bluesky, or any AT Protocol account, keeps your stargazing log across devices and lets you post pictures and host events.</p>' +
        '<form id="accountForm"><label>Your handle<input id="accountHandle" type="text" inputmode="url" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="you.bsky.social" required></label>' +
        switches(syncOn, placeOn) +
        note(message || (loginAvailable() ? 'You sign in on your account’s own site. Nightsky never sees your password.' : 'Signing in is not available in this copy of Nightsky.'), 'accountNote') +
        `<div class="row spread"><span></span><button class="primary" id="accountIn" ${loginAvailable() ? '' : 'disabled'}>Sign in</button></div></form>`
      : note(message, 'accountNote'));
  $('socialOn').onchange = (e) => {
    setSocial(e.target.checked);
    hub.refresh();
    $('announce').textContent = e.target.checked ? 'Achievements, Moon, Events and Sharing added to Settings.' : 'Sharing features hidden.';
    $('socialOn')?.focus({ preventScroll: true });
  };
  if (!on) return;
  $('accountForm').onsubmit = async (e) => {
    e.preventDefault();
    prefs.set('sync', $('accountSync').checked);
    prefs.set('shareLocation', $('accountPlace').checked);
    $('accountIn').disabled = true;
    say('Finding your account…');
    try {
      await login($('accountHandle').value);
    } catch (error) {
      say(
        navigator.onLine === false
          ? 'You’re offline. Try again when you’re connected.'
          : 'Couldn’t start signing in. Check the handle and try again. (' + (error?.message || error) + ')',
      );
      if ($('accountIn')) $('accountIn').disabled = false;
    }
  };
}

// The confirmation, and the deleting. Nothing is removed until Delete is pressed.
function renderErase(page, hub, account) {
  const { $, actions, btn, esc, list, note, toggle } = ui(),
    who = account.handle ? '@' + account.handle : 'your account';
  page.innerHTML =
    `<p><b>Delete your Nightsky data from Bluesky?</b></p>` +
    `<p>This removes the stargazing log and the badges that Nightsky saved to ${esc(who)}’s repository, and turns sync off so they are not sent again. It can’t be undone.</p>` +
    '<p>Stargazing events you host, your replies to events and your Bluesky posts are separate and stay where they are.</p>' +
    list(
      toggle({ id: 'eraseLocal', title: 'Also clear on this device', subtitle: 'Removes the log, streak and badges kept here too. Off, they stay on this device. Challenge progress and your journal are never touched.' }),
      'This device',
    ) +
    note('', 'eraseNote') +
    actions([btn('eraseCancel', 'Cancel'), btn('eraseGo', 'Delete', 'danger')]);
  const say = (text) => $('eraseNote') && ($('eraseNote').textContent = text);
  $('eraseCancel').onclick = () => hub.refresh();
  $('eraseCancel').focus({ preventScroll: true });
  $('eraseGo').onclick = async () => {
    const local = $('eraseLocal').checked;
    for (const id of ['eraseGo', 'eraseCancel', 'eraseLocal']) $(id).disabled = true;
    say('Deleting…');
    try {
      const { canErase, eraseLocal, eraseRemote, forgetSynced } = await import('./erase.js');
      if (canErase(account.scope) === false) throw new Error('This sign-in isn’t allowed to delete. Sign out, sign in again, then try once more');
      // Off first, so nothing is sent back while the records go.
      prefs.set('sync', false);
      await idle();
      const agent = await getAgent();
      if (!agent) throw new Error(navigator.onLine === false ? 'You’re offline' : 'Your account couldn’t be reached. You may need to sign in again');
      const store = await getStore(),
        deleted = await eraseRemote(agent, { progress: (n) => say(`Deleting… ${n} so far`) });
      await forgetSynced(store);
      if (local) await eraseLocal(store);
      window.dispatchEvent(new CustomEvent('nightsky:erased', { detail: { deleted, local } }));
      hub.open('account', {
        message:
          (deleted ? `Deleted ${deleted === 1 ? '1 record' : deleted + ' records'} from Bluesky.` : 'There was nothing of Nightsky’s on Bluesky.') +
          ' Sync is off.' +
          (local ? ' This device’s log is cleared.' : ''),
      });
    } catch (error) {
      say('Couldn’t finish: ' + (error?.message || error) + '. Sync is off; anything already deleted stays deleted.');
      for (const id of ['eraseGo', 'eraseCancel', 'eraseLocal']) if ($(id)) $(id).disabled = false;
    }
  };
}

// Keep an open page in step with sign-in, sign-out and sync results.
const showing = () => !!document.querySelector(PAGE) && !document.getElementById('eraseGo');
window.addEventListener('nightsky:auth', () => showing() && openSettings('account'));
window.addEventListener('nightsky:sync', () => {
  const line = document.getElementById('accountNote');
  if (showing() && line && getAccount()) line.textContent = syncLine();
});
