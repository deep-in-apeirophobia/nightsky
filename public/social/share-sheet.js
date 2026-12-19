// The share sheet: pick what to share, see it, write the words, then save
// it, hand it to the system share sheet, or post it to Bluesky when signed
// in. Loaded only when someone shares.
//
// Layout is kept apart from logic: every render* function returns markup
// with .ns-share-* classes and nothing else styles it.

import { getAccount, getAgent, getStore, log, openAccount, ui } from './index.js';
import { describe, placeName, renderCard, sharedTour, summarise } from './share-card.js';
import { drawCaption, encodeClean, photoCanvas } from './share-image.js';
import { APP_LINK, MAX_ALT, MAX_GRAPHEMES, canPost, countGraphemes, finalText, languageTag, problems, publish, suggestText } from './share-post.js';
import { sharePrefs } from './share.js';

const safe = (text) => String(text).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

const CSS = `
.ns-share{display:grid;gap:14px}
.ns-share[aria-busy=true] .ns-share-preview img{opacity:.45}
.ns-share-tabs{display:flex;gap:6px;flex-wrap:wrap}
.ns-share-tabs button{flex:1;min-height:40px;padding:6px 12px;border-radius:22px;font-size:14px;white-space:nowrap}
.ns-share-tabs button[aria-pressed=true]{background:var(--paper);color:var(--ink)}
.ns-share-preview{margin:0;border:1px solid var(--edge);border-radius:14px;overflow:hidden;background:#03060f;display:grid;place-items:center;min-height:150px}
.ns-share-preview img{display:block;max-width:100%;max-height:44vh;transition:opacity .15s}
.ns-share-preview p{margin:0!important;padding:26px 18px;text-align:center}
.ns-share-pick{display:grid;gap:8px}
.ns-share-file{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.ns-share label{margin:0}
.ns-share-field{display:grid;gap:2px}
.ns-share-field textarea{min-height:76px;resize:vertical;line-height:1.4}
.ns-share-field .ns-share-alt{min-height:96px;font-size:14px}
.ns-share-count{font-size:13px;color:var(--soft);text-align:right;font-variant-numeric:tabular-nums}
.ns-share-count.over{color:var(--destructive)}
.ns-share-hint{font-size:13px!important;margin:0!important}
.ns-share-language input{max-width:9em}
.ns-share-note{min-height:1.5em;margin:0!important}
.ns-share-actions{display:flex;gap:8px;flex-wrap:wrap}
.ns-share-actions button,.ns-share-actions a{flex:1;white-space:nowrap}
.ns-share-quiet{justify-self:start;min-height:0;padding:2px 0;border:0;background:none!important;color:var(--soft);font-size:14px;font-weight:450;text-decoration:underline;text-underline-offset:3px}
.ns-share-done{display:grid;gap:14px}
.ns-share-done a{color:var(--gold);font-weight:650}
.ns-share-settings button small{display:block}
`;
function style() {
  if (document.getElementById('nsShareStyle')) return;
  document.head.append(Object.assign(document.createElement('style'), { id: 'nsShareStyle', textContent: CSS }));
}

const SOURCES = { tour: 'Tour', view: 'This view', photo: 'My photo' };

function renderTabs(state) {
  if (state.sources.length < 2) return '';
  return (
    '<div class="ns-share-tabs" role="group" aria-label="What to share">' +
    state.sources.map((s) => `<button type="button" data-source="${s}" aria-pressed="${s === state.source}">${SOURCES[s]}</button>`).join('') +
    '</div>'
  );
}
function renderOptions(state) {
  if (state.source === 'photo')
    return (
      '<div class="ns-share-pick">' +
      `<button type="button" data-pick>${state.photo ? 'Choose another photo' : 'Choose or take a photo'}</button>` +
      '<input class="ns-share-file" type="file" accept="image/*" tabindex="-1" aria-hidden="true">' +
      '<p class="ns-share-hint">Only the picture is used. Where and when it was taken, and everything else stored in the file, is removed before it leaves this device.</p>' +
      (state.photo
        ? `<label><input type="checkbox" data-toggle="caption" ${state.caption ? 'checked' : ''}>Add a caption strip</label>` +
          (state.caption ? `<label>What you saw<input type="text" data-field="captionText" maxlength="80" value="${safe(state.captionText)}"></label>` : '')
        : '') +
      '</div>'
    );
  const shapes = { portrait: 'Tall', landscape: 'Wide' };
  return (
    '<div class="ns-share-tabs" role="group" aria-label="Shape">' +
    Object.keys(shapes)
      .map((s) => `<button type="button" data-shape="${s}" aria-pressed="${s === state.shape}">${shapes[s]}</button>`)
      .join('') +
    '</div>' +
    (state.placeName ? `<label><input type="checkbox" data-toggle="place" ${state.place ? 'checked' : ''}>Show “${safe(state.placeName)}” on the card</label>` : '')
  );
}
function renderWords(state) {
  return (
    `<div class="ns-share-field"><label for="nsShareText">${state.account ? 'Post' : 'Message'}</label>` +
    `<textarea id="nsShareText" data-field="text" rows="3">${safe(state.text)}</textarea><div class="ns-share-count" data-count="text"></div></div>` +
    `<label><input type="checkbox" data-toggle="link" ${state.link ? 'checked' : ''}>Add a link to ${APP_LINK}</label>` +
    (state.account
      ? '<div class="ns-share-field"><label for="nsShareAlt">Image description</label>' +
        `<textarea id="nsShareAlt" class="ns-share-alt" data-field="alt" rows="4" aria-describedby="nsShareAltHint" required>${safe(state.alt)}</textarea>` +
        `<p class="ns-share-hint" id="nsShareAltHint">${state.source === 'photo' ? 'Say what is in your photo. ' : ''}Read aloud to people who can’t see the image. Required.</p></div>` +
        `<label class="ns-share-language">Language<input type="text" data-field="language" list="nsShareLanguages" autocapitalize="none" spellcheck="false" maxlength="20" value="${safe(state.language)}"></label>` +
        `<datalist id="nsShareLanguages">${[...new Set(['en', ...(navigator.languages || [])])].map((l) => `<option value="${safe(l)}">`).join('')}</datalist>`
      : '')
  );
}
function renderActions(state) {
  const off = state.image ? '' : ' disabled',
    button = (id, label, primary) => `<button type="button" id="${id}"${primary ? ' class="primary"' : ''}${off}>${label}</button>`;
  return (
    '<p class="ns-share-note" role="status"></p><div class="ns-share-actions">' +
    button('nsShareSave', 'Save image', !state.account && !state.canShare) +
    (state.canShare ? button('nsShareSend', 'Share…', !state.account) : '') +
    (state.account ? button('nsSharePost', 'Post to Bluesky', true) : '') +
    '</div>' +
    (state.account
      ? `<p class="ns-share-hint">Posts as ${safe(state.account.handle ? '@' + state.account.handle : 'your account')}. Anyone can see it.</p>`
      : '<button type="button" class="ns-share-quiet" data-account>Post to Bluesky…</button>')
  );
}
function renderDone(url) {
  const { btn } = ui();
  return (
    '<div class="ns-share-done"><p>Your post is on Bluesky.</p>' +
    (url ? `<p><a href="${safe(url)}" target="_blank" rel="noopener">View the post</a></p>` : '') +
    '<div class="row spread"><span></span>' +
    btn('nsShareClose', 'Done', 'primary') +
    '</div></div>'
  );
}

const today = (time = Date.now()) => new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

// What was found tonight, for a photo's caption and first words.
async function foundTonight() {
  try {
    const events = await (await getStore()).tonight();
    return [...new Set(events.filter((e) => e.type === 'star' && e.name).map((e) => e.name))].slice(-3);
  } catch {
    return [];
  }
}

/** Opens the sheet. `kind` asks for 'tour', 'view' or 'photo'. */
export async function openSheet(kind) {
  style();
  const { $, panel, closePanel } = ui(),
    sky = window.nightsky?.sky?.() ?? null,
    sources = [...(sky && sharedTour(sky) ? ['tour'] : []), ...(sky?.chart ? ['view'] : []), 'photo'],
    found = await foundTonight();
  const state = {
    sources,
    source: sources.includes(kind) ? kind : sources[0],
    account: getAccount(),
    shape: sharePrefs.shape,
    link: sharePrefs.link,
    place: sharePrefs.place,
    placeName: sky ? placeName(sky) : null,
    language: sharePrefs.language,
    canShare: false,
    photo: null,
    caption: false,
    captionText: found.join(' · '),
    text: '',
    alt: '',
    edited: { text: false, alt: false },
    image: null,
    summary: null,
  };
  let turn = 0,
    url = '';
  const root = () => document.querySelector('.ns-share'),
    note = (text) => root()?.querySelector('.ns-share-note') && (root().querySelector('.ns-share-note').textContent = text);

  function count() {
    const box = root()?.querySelector('[data-count=text]');
    if (!box) return;
    const used = countGraphemes(finalText(state.text, state.link));
    box.textContent = `${used} / ${MAX_GRAPHEMES}`;
    box.classList.toggle('over', used > MAX_GRAPHEMES);
  }

  function draw() {
    const scrolled = root() ? $('panel').scrollTop : 0;
    panel(
      'Share',
      '<div class="ns-share">' +
        renderTabs(state) +
        `<figure class="ns-share-preview">${
          state.image
            ? `<img src="${url}" width="${state.image.width}" height="${state.image.height}" alt="${safe(state.alt)}">`
            : `<p>${state.source === 'photo' ? 'Choose a photo of tonight’s sky.' : 'Drawing…'}</p>`
        }</figure>` +
        renderOptions(state) +
        renderWords(state) +
        renderActions(state) +
        '</div>',
      true,
    );
    count();
    $('panel').scrollTop = scrolled;
    const box = root();
    box.onclick = (e) => {
      const el = e.target.closest('button');
      if (!el) return;
      if (el.dataset.source) return choose({ source: el.dataset.source });
      if (el.dataset.shape) {
        sharePrefs.set('shape', el.dataset.shape);
        return choose({ shape: el.dataset.shape });
      }
      if ('pick' in el.dataset) return box.querySelector('.ns-share-file').click();
      if ('account' in el.dataset) return openAccount();
      if (el.id === 'nsShareSave') return save();
      if (el.id === 'nsShareSend') return send();
      if (el.id === 'nsSharePost') return post();
    };
    box.oninput = (e) => {
      const field = e.target.dataset.field;
      if (!field) return;
      state[field] = e.target.value;
      if (field in state.edited) state.edited[field] = true;
      if (field === 'text') count();
      if (field === 'language') sharePrefs.set('language', languageTag(state.language) || 'en');
    };
    box.onchange = (e) => {
      const el = e.target;
      if (el.type === 'file') return el.files[0] && pick(el.files[0]);
      if (el.dataset.toggle === 'link') {
        state.link = el.checked;
        return count();
      }
      if (el.dataset.toggle) return choose({ [el.dataset.toggle]: el.checked });
      // The caption is part of the picture, so the picture is made again.
      if (el.dataset.field === 'captionText') return choose({});
    };
  }

  // Makes the image for the current choices. Later calls win over earlier ones.
  async function make() {
    const mine = ++turn;
    root()?.setAttribute('aria-busy', 'true');
    let canvas = null,
      alt = '',
      summary;
    try {
      if (state.source === 'photo') {
        summary = { kind: 'photo', found: found.map((name) => ({ name })), tonight: true };
        if (state.photo) {
          canvas = Object.assign(document.createElement('canvas'), { width: state.photo.width, height: state.photo.height });
          canvas.getContext('2d').drawImage(state.photo, 0, 0);
          const strip = state.caption && { left: state.captionText.trim(), right: today() + ' · Nightsky' };
          if (strip) drawCaption(canvas, strip);
          alt = 'A photo of the night sky.' + (strip ? ` A strip along the bottom reads “${[strip.left, strip.right].filter(Boolean).join(' · ')}”.` : '');
        }
      } else {
        const card = renderCard(sky, state.source, state.shape, { place: state.place });
        ({ canvas, summary } = card);
        alt = describe(summary, card.report);
      }
      const image = canvas ? await encodeClean(canvas) : null;
      if (mine !== turn) return;
      if (url) URL.revokeObjectURL(url);
      url = image ? URL.createObjectURL(image.blob) : '';
      Object.assign(state, { image, summary });
      if (!state.edited.alt) state.alt = alt.slice(0, MAX_ALT);
      if (!state.edited.text) state.text = suggestText(summary);
      state.canShare = !!image && !!navigator.canShare?.({ files: [file()] });
      if (root()) draw();
    } catch (error) {
      if (mine !== turn) return;
      console.warn('Nightsky: share image', error);
      state.image = null;
      if (root()) {
        draw();
        note(error?.message || 'Couldn’t make the image.');
      }
    }
  }
  function choose(change) {
    Object.assign(state, change);
    if ('source' in change) state.edited = { text: false, alt: false };
    // Nothing to save or send until a photo has been chosen.
    if (state.source === 'photo' && !state.photo) state.image = null;
    if (root()) draw();
    return make();
  }
  async function pick(chosen) {
    note('Reading the photo…');
    try {
      state.photo = await photoCanvas(chosen);
      state.edited.alt = false;
      await choose({});
    } catch (error) {
      note(error?.message || 'Couldn’t read that photo.');
    }
  }

  const file = () => new File([state.image.blob], `nightsky-${new Date().toISOString().slice(0, 10)}.jpg`, { type: 'image/jpeg' });
  const record = (via, more = {}) =>
    log({ type: 'share', kind: state.source, via, ...more }).catch((error) => console.warn('Nightsky: share not logged', error));

  function save() {
    const link = Object.assign(document.createElement('a'), { href: url, download: file().name });
    document.body.append(link);
    link.click();
    link.remove();
    note('Saved.');
    record('save');
  }
  async function send() {
    try {
      await navigator.share({ files: [file()], text: finalText(state.text, state.link) });
      record('system');
    } catch (error) {
      // Closing the system sheet is not a failure.
      if (error?.name !== 'AbortError') note('Couldn’t open sharing. Save the image instead.');
    }
  }
  async function post() {
    const wrong = problems(state);
    if (wrong.length) return note(wrong[0]);
    if (canPost(state.account.scope) === false) return note('This sign-in can’t post. Sign out and in again under Account to allow it.');
    const button = $('nsSharePost');
    button.disabled = true;
    note('Posting…');
    try {
      const agent = await getAgent();
      if (!agent) throw new Error(navigator.onLine === false ? 'you’re offline' : 'your account couldn’t be reached. You may need to sign in again');
      const done = await publish(agent, { ...state.image, alt: state.alt, text: state.text, link: state.link, language: state.language, handle: state.account.handle });
      record('bluesky', { uri: done.uri });
      panel('Shared', renderDone(done.url), true);
      $('nsShareClose').onclick = closePanel;
    } catch (error) {
      note('Couldn’t post: ' + (error?.message || error) + '.');
      if (button.isConnected) button.disabled = false;
    }
  }

  draw();
  await make();
  return state;
}
