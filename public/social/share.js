// Sharing: the small part that is always loaded. It draws the Sharing page
// in Settings and opens the share sheet. The card renderer,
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

/** Draws Settings › Sharing: the defaults, and a way into the share sheet. */
export function renderSharing(page, { ui }) {
  const { list, row, toggle } = ui;
  page.innerHTML =
    list(
      [
        toggle({ id: 'shareLink', title: 'Add a link to Nightsky', subtitle: 'Ends what you share with nightsky.atrin.dev. You can change it each time.', on: sharePrefs.link }),
        toggle({
          id: 'sharePlace',
          title: 'Show the place name on cards',
          subtitle: 'Only a place you chose by name, such as a city. Coordinates are never put on a card or in a post, and location data is removed from any photo you attach.',
          on: sharePrefs.place,
        }),
      ],
      'Defaults',
    ) + list(row({ id: 'shareOpen', icon: 'share', title: 'Share a card or a photo', subtitle: 'Save it, send it, or post it to Bluesky when signed in' }), 'Share');
  ui.$('shareLink').onchange = (e) => sharePrefs.set('link', e.target.checked);
  ui.$('sharePlace').onchange = (e) => sharePrefs.set('place', e.target.checked);
  ui.$('shareOpen').onclick = () => openShare();
}

export function init({ registerSection, ui }) {
  registerSection({ id: 'sharing', render: (page) => renderSharing(page, { ui: ui() }) });
}
