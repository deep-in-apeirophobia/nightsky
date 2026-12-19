// Text, facets and the app.bsky.feed.post record for a shared image. Nothing
// here touches the DOM or the network except publish(), which is handed an
// agent. Runs in Node for the tests.

export const POST = 'app.bsky.feed.post';
export const IMAGES = 'app.bsky.embed.images';
export const APP_URL = 'https://nightsky.atrin.dev';
// How the link reads in a post. The facet carries the full address.
export const APP_LINK = 'nightsky.atrin.dev';

// From the app.bsky.feed.post lexicon.
export const MAX_GRAPHEMES = 300;
export const MAX_BYTES = 3000;
// The lexicon sets no limit on alt text. Bluesky's own composer stops at 2000.
export const MAX_ALT = 2000;

const encoder = new TextEncoder();
const segmenter =
  typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

/** Length in UTF-8 bytes, the unit facets and `maxLength` are counted in. */
export const utf8Length = (text) => encoder.encode(String(text)).length;

/** The user-perceived characters of a string: an emoji with modifiers is one. */
export function graphemes(text) {
  text = String(text);
  if (segmenter) return Array.from(segmenter.segment(text), (part) => part.segment);
  // Without Intl.Segmenter, code points over-count joined emoji, so the
  // composer is stricter than the server, never looser.
  return Array.from(text);
}
export const countGraphemes = (text) => graphemes(text).length;

/** Shortens to at most `max` graphemes, ending in an ellipsis when cut. */
export function clip(text, max) {
  const parts = graphemes(text);
  if (parts.length <= max) return String(text);
  return (
    parts
      .slice(0, Math.max(0, max - 1))
      .join('')
      .trimEnd() + '…'
  );
}

/** The post text as it will be published, with the app link on its own line when wanted. */
export function finalText(text, link = false) {
  text = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!link || text.includes(APP_LINK)) return text;
  return text ? text + '\n\n' + APP_LINK : APP_LINK;
}

// A written-out address, or the app's own bare domain.
const LINKS = new RegExp('https?://[^\\s<>"]+|(?<![\\w@./-])' + APP_LINK.replaceAll('.', '\\.') + '(?:/[^\\s<>"]*)?', 'gi');

/**
 * Link facets for a post's text. `index` counts UTF-8 bytes, start inclusive
 * and end exclusive, as app.bsky.richtext.facet requires.
 */
export function linkFacets(text) {
  text = String(text);
  const facets = [];
  for (const match of text.matchAll(LINKS)) {
    // Punctuation that ends the sentence is not part of the address.
    let shown = match[0].replace(/[.,;:!?'"”’]+$/, '');
    if (shown.endsWith(')') && !shown.includes('(')) shown = shown.slice(0, -1);
    const uri = /^https?:/i.test(shown) ? shown : 'https://' + shown;
    try {
      new URL(uri);
    } catch {
      continue;
    }
    const byteStart = utf8Length(text.slice(0, match.index));
    facets.push({
      $type: 'app.bsky.richtext.facet',
      index: { byteStart, byteEnd: byteStart + utf8Length(shown) },
      features: [{ $type: 'app.bsky.richtext.facet#link', uri }],
    });
  }
  return facets;
}

/** A BCP 47 tag such as `en`, `pt-BR` or `zh-Hant-TW`, tidied; null when it is not one. */
export function languageTag(tag) {
  tag = String(tag ?? '').trim();
  if (!/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(tag)) return null;
  return tag
    .split('-')
    .map((part, i) =>
      !i
        ? part.toLowerCase()
        : part.length === 4
          ? part[0].toUpperCase() + part.slice(1).toLowerCase()
          : part.length === 2
            ? part.toUpperCase()
            : part.toLowerCase(),
    )
    .join('-');
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** Whole-number width:height in lowest terms. Records cannot hold fractions. */
export function aspectRatio(width, height) {
  width = Math.max(1, Math.round(width));
  height = Math.max(1, Math.round(height));
  const d = gcd(width, height);
  return { width: width / d, height: height / d };
}

/** What stops a post from being sent, as sentences for the composer; empty when it can go. */
export function problems({ text = '', link = false, alt = '', language } = {}) {
  const out = [],
    body = finalText(text, link),
    over = countGraphemes(body) - MAX_GRAPHEMES;
  if (over > 0) out.push(`The text is ${over} character${over === 1 ? '' : 's'} too long.`);
  else if (utf8Length(body) > MAX_BYTES) out.push('The text is too long.');
  if (!String(alt).trim()) out.push('Add a description of the image for people who can’t see it.');
  else if (countGraphemes(alt) > MAX_ALT) out.push('The image description is too long.');
  if (language && !languageTag(language)) out.push('The language should be a code such as en or pt-BR.');
  return out;
}

/**
 * Builds the app.bsky.feed.post record for one image.
 *   text      the person's words
 *   link      add the app link (and its facet) after the text
 *   image     { blob, width, height, alt }; blob is what uploadBlob returned
 *   language  BCP 47 tag, optional
 *   at        Date or epoch ms, default now
 * Throws when the post would break the lexicon's limits.
 */
export function buildPost({ text = '', link = false, image, language, at = Date.now() }) {
  const wrong = problems({ text, link, alt: image?.alt, language });
  if (wrong.length) throw new Error(wrong[0]);
  if (!image?.blob) throw new Error('The image was not uploaded.');
  const body = finalText(text, link),
    facets = linkFacets(body),
    lang = languageTag(language);
  return {
    $type: POST,
    text: body,
    ...(facets.length ? { facets } : {}),
    ...(lang ? { langs: [lang] } : {}),
    embed: {
      $type: IMAGES,
      images: [
        {
          image: image.blob,
          alt: String(image.alt).trim(),
          aspectRatio: aspectRatio(image.width, image.height),
        },
      ],
    },
    createdAt: new Date(at).toISOString(),
  };
}

/** The bsky.app address of a post, from its at:// uri. Null if it is not a post uri. */
export function postUrl(uri, handle) {
  const match = /^at:\/\/(did:[a-z0-9]+:[A-Za-z0-9._:%-]+)\/app\.bsky\.feed\.post\/([A-Za-z0-9._:~-]+)$/.exec(String(uri));
  if (!match) return null;
  return `https://bsky.app/profile/${handle && handle !== 'handle.invalid' ? handle : match[1]}/post/${match[2]}`;
}

/**
 * Whether a granted OAuth scope lets us post an image: true, false, or null
 * when the scope is unknown (then we try, and report what the server says).
 */
export function canPost(scope) {
  if (!scope) return null;
  const granted = String(scope).split(/\s+/);
  if (granted.includes('transition:generic')) return true;
  const blob = granted.some((s) => /^blob(:|\?accept=)(\*\/\*|image\/(\*|jpeg))/.test(s)),
    post = granted.some((s) => {
      const [, name, query = ''] = /^repo:([^?]+)(?:\?(.*))?$/.exec(s) || [];
      if (name !== POST && name !== '*') return false;
      const actions = new URLSearchParams(query).getAll('action');
      return !actions.length || actions.includes('create');
    });
  return blob && post;
}

/**
 * Uploads the image and creates the post. `agent` is an @atproto/api Agent
 * (or anything with the same two calls). Resolves to { uri, cid, url, record }.
 */
export async function publish(agent, { blob, width, height, alt, text, link, language, handle, at }) {
  // Checked before uploading, so a post that cannot be made leaves no stray blob.
  const wrong = problems({ text, link, alt, language });
  if (wrong.length) throw new Error(wrong[0]);
  const uploaded = await agent.com.atproto.repo.uploadBlob(blob, { encoding: blob.type || 'image/jpeg' });
  const record = buildPost({ text, link, language, at, image: { blob: uploaded.data.blob, width, height, alt } });
  const created = await agent.com.atproto.repo.createRecord({
    repo: agent.assertDid ?? agent.did,
    collection: POST,
    record,
  });
  const { uri, cid } = created.data;
  return { uri, cid, url: postUrl(uri, handle), record };
}

const list = (names) =>
  names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);

/**
 * The words a post starts with. `summary` comes from share-card.js:
 *   { kind: 'tour' | 'view' | 'photo', found: [{ name, from? }], facing, patterns, tonight, date }
 */
export function suggestText(summary = {}) {
  const { kind, found = [], patterns = [], facing, tonight = true, date = '' } = summary,
    when = tonight ? 'tonight' : date ? 'on ' + date : '';
  let text;
  if (kind === 'tour' && found.length) {
    const last = found.at(-1),
      names = found.map((f) => f.name);
    if (found.length <= 2 && last.from) text = `Found ${last.name} from ${last.from} ${when}`;
    else if (found.length <= 3) text = `Found ${list(names)} ${when}`;
    else text = `Found ${names.slice(0, 3).join(', ')} and ${found.length - 3} more on ${tonight ? 'tonight’s' : 'a'} sky tour`;
    text = text.trim() + ' 🌟';
  } else if (kind === 'photo') text = found.length ? `${list(found.map((f) => f.name))} ${when}`.trim() + ' 🌟' : `Out under the stars ${when}`.trim() + ' 🌟';
  else if (patterns.length) text = `${list(patterns.slice(0, 3))} ${when}${facing ? ', looking ' + facing : ''}`.trim() + ' ✨';
  else text = `The sky ${when}${facing ? ', looking ' + facing : ''}`.trim() + ' ✨';
  return clip(text, MAX_GRAPHEMES - countGraphemes(APP_LINK) - 2);
}
