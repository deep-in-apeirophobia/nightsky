// Sharing: the small part that is always loaded. It adds the "Sharing"
// section to the Account panel and opens the share sheet. The card renderer,
// the image encoder and the sheet itself (share-sheet.js and what it
// imports) are fetched only when someone shares.

import { prefs } from './config.js';

/** The person's sharing defaults. Coordinates are not an option anywhere. */
export const sharePrefs = {
  get link() {
    return prefs.get('share.link', true);
  },
  get place() {
    return prefs.get('share.place', false);
  },
  get shape() {
    return prefs.get('share.shape', 'portrait') === 'landscape' ? 'landscape' : 'portrait';
  },
  get language() {
    return prefs.get('share.language', 'en');
  },
  set: (key, value) => prefs.set('share.' + key, value),
};

/**
 * Opens the share sheet. `kind` is 'tour', 'view' or 'photo'; the sheet
 * falls back to what is available.
 */
export const openShare = async (kind) => (await import('./share-sheet.js')).openSheet(kind);

/** Draws the Sharing section of the Account panel. */
export function renderSharing(el) {
  el.className = 'ns-share-settings';
  el.innerHTML =
    `<label><input type="checkbox" data-pref="link" aria-describedby="nsShareLinkNote" ${sharePrefs.link ? 'checked' : ''}>Add a link to Nightsky</label>` +
    '<p id="nsShareLinkNote">Ends what you share with nightsky.atrin.dev. You can change it each time.</p>' +
    `<label><input type="checkbox" data-pref="place" aria-describedby="nsSharePlaceNote" ${sharePrefs.place ? 'checked' : ''}>Show the place name on cards</label>` +
    '<p id="nsSharePlaceNote">Only a place you chose by name, such as a city. Coordinates are never put on a card or in a post, and location data is removed from any photo you attach.</p>' +
    '<button type="button" class="entry" data-open>Share a card or a photo<small>Save it, send it, or post it to Bluesky when signed in.</small></button>';
  el.onchange = (e) => e.target.dataset.pref && sharePrefs.set(e.target.dataset.pref, e.target.checked);
  el.querySelector('[data-open]').onclick = () => openShare();
}

export function init({ registerSection }) {
  registerSection({ id: 'sharing', title: 'Sharing', order: 60, render: renderSharing });
}
