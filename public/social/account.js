// The Account panel: sign in, sign out, the two sync switches, and whatever
// sections feature modules have registered. Drawn with the app's own panel()
// and btn() helpers, handed over by the hook as `ui`.

import { getAccount, login, loginAvailable, logout } from './auth.js';
import { prefs } from './config.js';
import { getStore, sections, syncNow, ui } from './index.js';
import { replace } from './sync.js';

const safe = (text) => String(text).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const SYNC_NOTE =
  'Saves what you found and when to your account’s repository, which anyone can read, and brings it back on your other devices.';
const PLACE_NOTE = 'Adds where you were, rounded to about 11 km, to each synced session. Off, your location never leaves this device.';

function switches(syncOn, placeOn) {
  return (
    `<label><input id="accountSync" type="checkbox" aria-describedby="accountSyncNote" ${syncOn ? 'checked' : ''}>Sync my stargazing log</label><p id="accountSyncNote">${SYNC_NOTE}</p>` +
    `<label><input id="accountPlace" type="checkbox" aria-describedby="accountPlaceNote" ${placeOn ? 'checked' : ''}>Share approximate location</label><p id="accountPlaceNote">${PLACE_NOTE}</p>`
  );
}

function syncLine() {
  const last = prefs.get('lastSync');
  if (!prefs.get('sync', false)) return 'Sync is off. Your log stays on this device.';
  if (!last) return 'Not synced yet.';
  if (last.error) return 'Last sync failed: ' + safe(last.error);
  return 'Synced at ' + new Date(last.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.';
}

/** Opens the Account panel. `message` is shown in its status line. */
export async function openAccount(message = '') {
  const { $, panel, btn } = ui(),
    account = getAccount(),
    // On by default, and shown before signing in so it is a choice.
    syncOn = prefs.get('sync', !account),
    placeOn = prefs.get('shareLocation', false);
  const core = account
    ? `<p>Signed in as <b>${safe(account.handle ? '@' + account.handle : account.did)}</b>.</p>` +
      switches(syncOn, placeOn) +
      `<p id="accountNote" role="status">${safe(message) || syncLine()}</p>` +
      '<p>Signing out leaves your log on this device.</p><div class="row spread">' +
      btn('accountOut', 'Sign out') +
      btn('accountNow', 'Sync now', 'primary') +
      '</div>'
    : '<p>Optional. Everything in Nightsky works without an account. Signing in with Bluesky, or any AT Protocol account, keeps your stargazing log across devices and lets you share to Bluesky.</p>' +
      '<form id="accountForm"><label>Your handle<input id="accountHandle" type="text" inputmode="url" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="you.bsky.social" required></label>' +
      switches(syncOn, placeOn) +
      `<p id="accountNote" role="status">${safe(message) || (loginAvailable() ? 'You sign in on your account’s own site. Nightsky never sees your password.' : 'Signing in is not available in this copy of Nightsky.')}</p>` +
      `<div class="row spread"><span></span><button class="primary" id="accountIn" ${loginAvailable() ? '' : 'disabled'}>Sign in</button></div></form>`;
  const extra = sections();
  panel(
    'Account',
    `<div id="accountRoot">${core}</div>` +
      extra.map((s) => `<section id="accountSection-${safe(s.id)}"><h3>${safe(s.title)}</h3><div></div></section>`).join(''),
  );
  const note = (text) => $('accountNote') && ($('accountNote').textContent = text);

  if (account) {
    $('accountNow').hidden = !syncOn;
    $('accountSync').onchange = (e) => {
      prefs.set('sync', e.target.checked);
      $('accountNow').hidden = !e.target.checked;
      note(e.target.checked ? 'Syncing…' : 'Sync is off. Your log stays on this device.');
      if (e.target.checked) syncNow();
    };
    $('accountPlace').onchange = async (e) => {
      prefs.set('shareLocation', e.target.checked);
      await replace(await getStore());
      if (prefs.get('sync', false)) syncNow();
    };
    $('accountNow').onclick = () => {
      note('Syncing…');
      syncNow();
    };
    $('accountOut').onclick = async () => {
      $('accountOut').disabled = true;
      await logout();
    };
  } else {
    $('accountForm').onsubmit = async (e) => {
      e.preventDefault();
      prefs.set('sync', $('accountSync').checked);
      prefs.set('shareLocation', $('accountPlace').checked);
      $('accountIn').disabled = true;
      note('Finding your account…');
      try {
        await login($('accountHandle').value);
      } catch (error) {
        note(
          navigator.onLine === false
            ? 'You’re offline. Try again when you’re connected.'
            : 'Couldn’t start signing in. Check the handle and try again. (' + (error?.message || error) + ')',
        );
        if ($('accountIn')) $('accountIn').disabled = false;
      }
    };
  }

  for (const section of extra) {
    const box = $('accountSection-' + section.id)?.lastElementChild;
    try {
      if (box) await section.render(box, { account });
    } catch (error) {
      console.warn('Nightsky: section', section.id, error);
    }
  }
}

// Keep an open panel in step with sign-in, sign-out and sync results.
const showing = () => !!document.getElementById('accountRoot');
window.addEventListener('nightsky:auth', () => showing() && openAccount());
window.addEventListener('nightsky:sync', () => {
  const note = document.getElementById('accountNote');
  if (showing() && note && getAccount()) note.textContent = syncLine().replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
});
