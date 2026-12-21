import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  APP_LINK,
  APP_URL,
  MAX_GRAPHEMES,
  aspectRatio,
  buildPost,
  canPost,
  clip,
  countGraphemes,
  finalText,
  languageTag,
  linkFacets,
  postUrl,
  problems,
  publish,
  suggestText,
  utf8Length,
} from '../public/social/share-post.js';
import { BLOB_LIMIT, TARGET_BYTES, fitBox, fitUnder, jpegMetadata, jpegSegments, stripJpegMetadata } from '../public/social/share-image.js';
import { SHAPES, describe, drawCard, frame, levelAxes, sharedTour, summarise } from '../public/social/share-card.js';
import { SCOPE } from '../public/social/config.js';

const file = (path) => readFileSync(new URL('../public/' + path, import.meta.url), 'utf8');
const lexicon = (id) => JSON.parse(readFileSync(new URL(`./fixtures/lexicons/${id}.json`, import.meta.url), 'utf8'));
const bytesOf = (text) => new TextEncoder().encode(text);
const sliceBytes = (text, { byteStart, byteEnd }) => new TextDecoder().decode(bytesOf(text).slice(byteStart, byteEnd));

// ---- Text ----

test('graphemes are counted the way a reader sees them', () => {
  assert.equal(countGraphemes(''), 0);
  assert.equal(countGraphemes('Sirius'), 6);
  assert.equal(countGraphemes('🌟'), 1);
  assert.equal(countGraphemes('👨‍👩‍👧‍👦'), 1); // four people joined into one family
  assert.equal(countGraphemes('🇮🇷🇳🇿'), 2); // flags are pairs of code points
  assert.equal(countGraphemes('👍🏽'), 1); // skin tone modifier
  assert.equal(countGraphemes('e\u0301'), 1); // e + combining acute
  assert.equal(countGraphemes('ستاره'), 5);
  assert.equal(countGraphemes('नमस्ते'), 3);
  assert.equal(countGraphemes('オリオン座'), 5);
  // The same strings are far longer in UTF-16 units and UTF-8 bytes.
  assert.equal('👨‍👩‍👧‍👦'.length, 11);
  assert.equal(utf8Length('👨‍👩‍👧‍👦'), 25);
  assert.equal(utf8Length('ستاره'), 10);
});

test('clip cuts on a grapheme, never through an emoji', () => {
  assert.equal(clip('short', 10), 'short');
  const cut = clip('🌟'.repeat(10), 5);
  assert.equal(countGraphemes(cut), 5);
  assert.ok(cut.endsWith('…'));
  assert.ok(!/[\ud800-\udbff]$/.test(cut.slice(0, -1)));
  assert.equal(countGraphemes(clip('👨‍👩‍👧‍👦'.repeat(400), 300)), 300);
});

test('the app link is added once, on its own line', () => {
  assert.equal(finalText('Found Sirius 🌟', true), 'Found Sirius 🌟\n\n' + APP_LINK);
  assert.equal(finalText('Found Sirius 🌟', false), 'Found Sirius 🌟');
  assert.equal(finalText('', true), APP_LINK);
  assert.equal(finalText(`See ${APP_LINK} for more`, true), `See ${APP_LINK} for more`);
  assert.equal(finalText('  a\r\nb  ', false), 'a\nb');
});

test('link facets count UTF-8 bytes, after emoji and non-Latin text too', () => {
  for (const lead of [
    'Found Sirius from Orion’s Belt tonight 🌟',
    '👨‍👩‍👧‍👦🇮🇷 امشب شباهنگ را پیدا کردم',
    '今夜、オリオン座の三つ星からシリウスを見つけました ✨',
    'नमस्ते 🌌 e\u0301toile',
  ]) {
    const text = finalText(lead, true),
      facets = linkFacets(text);
    assert.equal(facets.length, 1, lead);
    const [{ index, features }] = facets;
    assert.equal(sliceBytes(text, index), APP_LINK, lead);
    assert.equal(index.byteEnd, utf8Length(text), lead);
    assert.equal(index.byteStart, utf8Length(lead) + 2, lead);
    assert.deepEqual(features, [{ $type: 'app.bsky.richtext.facet#link', uri: APP_URL }]);
    // The JavaScript index would be wrong whenever the lead is not ASCII.
    assert.notEqual(index.byteStart, text.indexOf(APP_LINK), lead);
  }
});

test('written-out addresses get facets and sentence punctuation is left out', () => {
  const text = 'ستاره 🌟 https://example.com/a?b=1, and (https://example.org/x). Also nightsky.atrin.dev/guide!',
    facets = linkFacets(text);
  assert.deepEqual(
    facets.map((f) => [sliceBytes(text, f.index), f.features[0].uri]),
    [
      ['https://example.com/a?b=1', 'https://example.com/a?b=1'],
      ['https://example.org/x', 'https://example.org/x'],
      ['nightsky.atrin.dev/guide', 'https://nightsky.atrin.dev/guide'],
    ],
  );
  assert.deepEqual(linkFacets('no links here, not even me@nightsky.atrin.dev'), []);
  assert.deepEqual(linkFacets('notnightsky.atrin.dev'), []);
});

test('language tags are tidied or refused', () => {
  assert.equal(languageTag('EN'), 'en');
  assert.equal(languageTag('pt-br'), 'pt-BR');
  assert.equal(languageTag('zh-hant-tw'), 'zh-Hant-TW');
  assert.equal(languageTag(' fa '), 'fa');
  for (const bad of ['', 'english', 'e', 'en_US', 'en-', '12']) assert.equal(languageTag(bad), null, bad);
});

test('the first words are short, natural and fit with the link', () => {
  assert.equal(
    suggestText({ kind: 'tour', found: [{ name: 'Orion’s Belt' }, { name: 'Sirius', from: 'Orion’s Belt' }], tonight: true }),
    'Found Sirius from Orion’s Belt tonight 🌟',
  );
  assert.equal(suggestText({ kind: 'tour', found: [{ name: 'Polaris' }], tonight: true }), 'Found Polaris tonight 🌟');
  assert.equal(
    suggestText({ kind: 'tour', found: ['Big Dipper', 'Polaris', 'Arcturus'].map((name) => ({ name })), tonight: true }),
    'Found Big Dipper, Polaris and Arcturus tonight 🌟',
  );
  assert.equal(
    suggestText({ kind: 'tour', found: ['A', 'B', 'C', 'D', 'E'].map((name) => ({ name })), tonight: true }),
    'Found A, B, C and 2 more on tonight’s sky tour 🌟',
  );
  assert.equal(suggestText({ kind: 'view', patterns: ['Orion'], facing: 'south', tonight: true }), 'Orion tonight, looking south ✨');
  assert.equal(suggestText({ kind: 'view', patterns: [], facing: 'north', tonight: false, date: 'Sat 31 Jan 2026' }), 'The sky on Sat 31 Jan 2026, looking north ✨');
  assert.equal(suggestText({ kind: 'photo', found: [], tonight: true }), 'Out under the stars tonight 🌟');
  const long = suggestText({ kind: 'view', patterns: ['x'.repeat(400)], tonight: true });
  assert.ok(countGraphemes(finalText(long, true)) <= MAX_GRAPHEMES);
});

// ---- The record, checked against Bluesky's own lexicons ----

const FORMATS = {
  datetime: (v) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(v) && !Number.isNaN(Date.parse(v)),
  uri: (v) => /^[a-z][a-z0-9+.-]*:\S+$/i.test(v),
  language: (v) => /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/.test(v),
  did: (v) => /^did:[a-z]+:\S+$/.test(v),
};
// Just enough of the Lexicon rules to check a post: every type our record uses.
function check(value, def, home, path = 'record') {
  const fail = (why) => assert.fail(`${path}: ${why}`);
  const resolve = (ref) => {
    const [id, name = 'main'] = ref.split('#'),
      doc = id ? lexicon(id) : home;
    return [doc.defs[name] ?? fail('no such def ' + ref), doc];
  };
  if (def.type === 'ref') return check(value, ...resolve(def.ref), path);
  if (def.type === 'union') {
    const full = (ref) => (ref.startsWith('#') ? home.id + ref : ref).replace(/#main$/, '');
    if (!def.refs.map(full).includes(value?.$type)) fail(`$type ${value?.$type} is not in the union`);
    return check(value, ...resolve(value.$type), path);
  }
  if (def.type === 'record') return check(value, def.record, home, path);
  if (def.type === 'object') {
    if (!value || typeof value !== 'object') fail('not an object');
    for (const key of def.required || []) if (value[key] === undefined) fail('missing ' + key);
    for (const [key, item] of Object.entries(value)) {
      if (key === '$type') continue;
      if (!def.properties[key]) fail('unknown field ' + key);
      check(item, def.properties[key], home, path + '.' + key);
    }
    return;
  }
  if (def.type === 'array') {
    if (!Array.isArray(value)) fail('not an array');
    if (def.maxLength && value.length > def.maxLength) fail('too many items');
    return value.forEach((item, i) => check(item, def.items, home, `${path}[${i}]`));
  }
  if (def.type === 'string') {
    if (typeof value !== 'string') fail('not a string');
    if (def.maxLength && utf8Length(value) > def.maxLength) fail('too many bytes');
    if (def.maxGraphemes && countGraphemes(value) > def.maxGraphemes) fail('too many graphemes');
    if (def.format && !FORMATS[def.format](value)) fail(`not a ${def.format}: ${value}`);
    return;
  }
  if (def.type === 'integer') {
    if (!Number.isInteger(value)) fail('not an integer');
    if (def.minimum !== undefined && value < def.minimum) fail('below minimum');
    return;
  }
  if (def.type === 'blob') {
    if (value?.$type !== 'blob' || !value.ref?.$link) fail('not a blob reference');
    if (!def.accept.some((type) => new RegExp('^' + type.replace('*', '.+') + '$').test(value.mimeType))) fail('type not accepted');
    if (value.size > def.maxSize) fail('blob too large');
    return;
  }
  fail('unhandled type ' + def.type);
}
const valid = (record) => {
  const doc = lexicon('app.bsky.feed.post');
  assert.equal(record.$type, doc.id);
  check(record, doc.defs.main, doc);
};
const blob = (size = 412_345) => ({ $type: 'blob', ref: { $link: 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku' }, mimeType: 'image/jpeg', size });

test('the post record matches the app.bsky.feed.post lexicon', () => {
  const record = buildPost({
    text: 'امشب شباهنگ را پیدا کردم 🌟',
    link: true,
    language: 'FA',
    at: Date.UTC(2026, 11, 19, 21, 40),
    image: { blob: blob(), width: 1200, height: 1500, alt: 'A star chart.' },
  });
  valid(record);
  assert.deepEqual(record, {
    $type: 'app.bsky.feed.post',
    text: 'امشب شباهنگ را پیدا کردم 🌟\n\nnightsky.atrin.dev',
    facets: [
      {
        $type: 'app.bsky.richtext.facet',
        index: { byteStart: 51, byteEnd: 69 },
        features: [{ $type: 'app.bsky.richtext.facet#link', uri: 'https://nightsky.atrin.dev' }],
      },
    ],
    langs: ['fa'],
    embed: {
      $type: 'app.bsky.embed.images',
      images: [{ image: blob(), alt: 'A star chart.', aspectRatio: { width: 4, height: 5 } }],
    },
    createdAt: '2026-12-19T21:40:00.000Z',
  });
  // Records cannot hold floats anywhere.
  JSON.stringify(record, (key, value) => (typeof value === 'number' ? assert.ok(Number.isInteger(value), key) : 0, value));

  const bare = buildPost({ text: '', image: { blob: blob(), width: 1600, height: 900, alt: 'Stars.' } });
  valid(bare);
  assert.equal(bare.text, '');
  assert.ok(!('facets' in bare) && !('langs' in bare));
  assert.deepEqual(bare.embed.images[0].aspectRatio, { width: 16, height: 9 });
});

test('the validator itself notices a broken record', () => {
  const good = () => buildPost({ text: 'hi', image: { blob: blob(), width: 4, height: 5, alt: 'x' } });
  const broken = [
    (r) => delete r.createdAt,
    (r) => (r.text = 'x'.repeat(301)),
    (r) => (r.embed.images[0].aspectRatio.width = 1.5),
    (r) => (r.embed.images[0].aspectRatio.height = 0),
    (r) => delete r.embed.images[0].alt,
    (r) => (r.embed.images[0].image = blob(BLOB_LIMIT + 1)),
    (r) => (r.embed.images[0].image.mimeType = 'video/mp4'),
    (r) => (r.langs = ['not a language']),
    (r) => (r.facets = [{ index: { byteStart: -1, byteEnd: 2 }, features: [] }]),
  ];
  for (const breakIt of broken) {
    const record = good();
    breakIt(record);
    assert.throws(() => valid(record), assert.AssertionError, String(breakIt));
  }
});

test('a post that breaks the limits is refused before anything is sent', () => {
  const image = { blob: blob(), width: 4, height: 5, alt: 'A chart.' };
  assert.deepEqual(problems({ text: 'ok', alt: 'A chart.', language: 'en' }), []);
  // 300 emoji fit; the link pushes it over, and it is graphemes that are counted.
  const emoji = '🌟'.repeat(300);
  assert.equal(buildPost({ text: emoji, image }).text, emoji);
  assert.throws(() => buildPost({ text: emoji, link: true, image }), /20 characters too long/);
  // The lexicon also caps bytes: 300 joined family emoji are 7500 of them.
  assert.throws(() => buildPost({ text: '👨‍👩‍👧‍👦'.repeat(300), image }), /too long/);
  assert.throws(() => buildPost({ text: 'x'.repeat(301), image }), /1 character too long/);
  assert.throws(() => buildPost({ text: 'ok', image: { ...image, alt: '  ' } }), /description/);
  assert.throws(() => buildPost({ text: 'ok', language: 'klingon!', image }), /language/);
  assert.throws(() => buildPost({ text: 'ok', image: { ...image, blob: null } }), /not uploaded/);
});

test('aspect ratios are whole numbers in lowest terms', () => {
  assert.deepEqual(aspectRatio(1200, 1500), { width: 4, height: 5 });
  assert.deepEqual(aspectRatio(1600, 900), { width: 16, height: 9 });
  assert.deepEqual(aspectRatio(2000, 1333), { width: 2000, height: 1333 });
  assert.deepEqual(aspectRatio(0.2, 99.6), { width: 1, height: 100 });
});

test('post links come from the returned at-uri', () => {
  const uri = 'at://did:plc:abc123xyz/app.bsky.feed.post/3lcx2k4hq2s2a';
  assert.equal(postUrl(uri, 'atrin.dev'), 'https://bsky.app/profile/atrin.dev/post/3lcx2k4hq2s2a');
  assert.equal(postUrl(uri), 'https://bsky.app/profile/did:plc:abc123xyz/post/3lcx2k4hq2s2a');
  assert.equal(postUrl(uri, 'handle.invalid'), 'https://bsky.app/profile/did:plc:abc123xyz/post/3lcx2k4hq2s2a');
  assert.equal(postUrl('at://did:plc:abc/dev.atrin.nightsky.badge/x'), null);
  assert.equal(postUrl('https://evil.example/"><script>'), null);
});

test('the scopes the app asks for are enough to post an image, and narrower ones are noticed', () => {
  assert.equal(canPost(SCOPE), true);
  assert.equal(canPost('atproto transition:generic'), true);
  assert.equal(canPost('atproto repo:app.bsky.feed.post?action=create'), false);
  assert.equal(canPost('atproto blob:image/*'), false);
  assert.equal(canPost('atproto repo:app.bsky.feed.post?action=delete blob:image/*'), false);
  assert.equal(canPost('atproto repo:app.bsky.feed.post blob:*/*'), true);
  assert.equal(canPost('atproto repo:app.bsky.feed.post?action=create blob?accept=image/*'), true);
  assert.equal(canPost('atproto repo:app.bsky.feed.post?action=create blob:video/*'), false);
  assert.equal(canPost(null), null);
});

test('publishing uploads the blob, then creates one post, against a fake agent', async () => {
  const calls = [];
  const agent = {
    assertDid: 'did:plc:fake',
    com: {
      atproto: {
        repo: {
          async uploadBlob(data, options) {
            calls.push(['uploadBlob', data, options]);
            return { data: { blob: blob(data.size) } };
          },
          async createRecord(input) {
            calls.push(['createRecord', input]);
            return { data: { uri: `at://${input.repo}/${input.collection}/3lfake2222222`, cid: 'bafyfake' } };
          },
        },
      },
    },
  };
  const image = new Blob([new Uint8Array(1234)], { type: 'image/jpeg' });
  const done = await publish(agent, {
    blob: image,
    width: 1200,
    height: 1500,
    alt: 'A star chart.',
    text: 'Found Sirius 🌟',
    link: true,
    language: 'en',
    handle: 'someone.test',
    at: 0,
  });
  assert.deepEqual(
    calls.map((c) => c[0]),
    ['uploadBlob', 'createRecord'],
  );
  assert.equal(calls[0][1], image);
  assert.deepEqual(calls[0][2], { encoding: 'image/jpeg' });
  assert.equal(calls[1][1].repo, 'did:plc:fake');
  assert.equal(calls[1][1].collection, 'app.bsky.feed.post');
  valid(calls[1][1].record);
  assert.equal(calls[1][1].record.embed.images[0].image.size, 1234);
  assert.equal(done.url, 'https://bsky.app/profile/someone.test/post/3lfake2222222');
  assert.equal(done.uri, 'at://did:plc:fake/app.bsky.feed.post/3lfake2222222');

  // Nothing is uploaded for a post that could never be created.
  calls.length = 0;
  await assert.rejects(publish(agent, { blob: image, width: 1, height: 1, alt: '', text: 'x' }), /description/);
  assert.equal(calls.length, 0);
});

// ---- Images ----

test('the limits match the lexicon', () => {
  const max = lexicon('app.bsky.embed.images').defs.image.properties.image.maxSize;
  assert.equal(BLOB_LIMIT, max);
  assert.ok(TARGET_BYTES < 1_000_000 && TARGET_BYTES < max);
  // The upload endpoint takes any encoding; the type is enforced by the embed.
  assert.equal(lexicon('com.atproto.repo.uploadBlob').defs.main.input.encoding, '*/*');
  assert.deepEqual(lexicon('app.bsky.embed.images').defs.image.properties.image.accept, ['image/*']);
});

test('compression drops quality, then size, until the image is under the limit', async () => {
  // A stand-in encoder: bytes grow with area and quality, as a JPEG's do.
  const encoder = (full) => {
    const tried = [];
    return [async (quality, scale) => (tried.push([quality, scale]), { size: Math.round(full * scale * scale * quality * quality) }), tried];
  };
  const [small, smallTried] = encoder(400_000);
  assert.deepEqual(await fitUnder(small), { blob: { size: 324_000 }, quality: 0.9, scale: 1 });
  assert.equal(smallTried.length, 1);

  for (const full of [1_500_000, 4_000_000, 12_000_000, 30_000_000]) {
    const [encode, tried] = encoder(full),
      fitted = await fitUnder(encode);
    assert.ok(fitted.blob.size <= TARGET_BYTES, `${full} -> ${fitted.blob.size}`);
    // Quality gives way before dimensions do.
    assert.deepEqual(tried[0], [0.9, 1]);
    if (tried.length > 1) assert.equal(tried[1][1], 1);
    // It stops at the first fit, which is the best-looking one.
    assert.ok(tried.slice(0, -1).every(([q, s]) => full * s * s * q * q > TARGET_BYTES));
  }
  const [encode] = encoder(4_000_000);
  assert.ok((await fitUnder(encode, 100_000)).blob.size <= 100_000);
  await assert.rejects(
    fitUnder(async () => ({ size: 5_000_000 })),
    /small enough/,
  );
});

test('photos are scaled down to 2000 px, never up', () => {
  assert.deepEqual(fitBox(4032, 3024), { width: 2000, height: 1500 });
  assert.deepEqual(fitBox(3024, 4032), { width: 1500, height: 2000 });
  assert.deepEqual(fitBox(800, 600), { width: 800, height: 600 });
  assert.deepEqual(fitBox(12000, 10), { width: 2000, height: 2 });
});

// A JPEG as a phone writes it: EXIF with a GPS position, XMP, an ICC profile,
// a comment, and a video stuck on after the end of the picture.
const SECRET = 'GPS 51.5074N 0.1278W';
function phoneJpeg() {
  const segment = (marker, body) => {
    const data = typeof body === 'string' ? [...Buffer.from(body, 'latin1')] : body,
      length = data.length + 2;
    return [0xff, marker, length >> 8, length & 255, ...data];
  };
  // A little-endian TIFF: IFD0 points at a GPS IFD holding latitude 51/1, 30/1, 2664/100.
  const tiff = [
    0x49, 0x49, 0x2a, 0, 8, 0, 0, 0,
    1, 0, 0x25, 0x88, 4, 0, 1, 0, 0, 0, 26, 0, 0, 0, 0, 0, 0, 0,
    2, 0,
    1, 0, 2, 0, 2, 0, 0, 0, 0x4e, 0, 0, 0,
    2, 0, 5, 0, 3, 0, 0, 0, 56, 0, 0, 0,
    0, 0, 0, 0,
    51, 0, 0, 0, 1, 0, 0, 0, 30, 0, 0, 0, 1, 0, 0, 0, 0x68, 0x0a, 0, 0, 100, 0, 0, 0,
  ];
  const picture = [
    ...segment(0xdb, [0, ...new Array(64).fill(1)]),
    ...segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
    ...segment(0xc4, [0, ...new Array(16).fill(0)]),
    ...segment(0xda, [1, 1, 0, 0, 63, 0]),
    // Scan data, with a stuffed FF 00 and a restart marker inside it.
    0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56,
    0xff, 0xd9,
  ];
  return new Uint8Array([
    0xff, 0xd8,
    ...segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...segment(0xe1, [...Buffer.from('Exif\0\0', 'latin1'), ...tiff, ...Buffer.from(SECRET, 'latin1')]),
    ...segment(0xe1, 'http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><exif:GPSLatitude>51,30.44N</exif:GPSLatitude></x:xmpmeta>'),
    ...segment(0xe2, 'ICC_PROFILE\0\x01\x01profile'),
    ...segment(0xe2, 'MPF\0second image index'),
    ...segment(0xed, 'Photoshop 3.0\x008BIM caption: my back garden'),
    ...segment(0xe0, 'JFXX\0\x10thumbnail'),
    ...segment(0xfe, 'taken at home'),
    ...picture,
    ...Buffer.from('ftypmp4 a motion photo with its own GPS atom', 'latin1'),
  ]);
}
const has = (bytes, text) => Buffer.from(bytes).includes(Buffer.from(text, 'latin1'));

test('EXIF, GPS and every other kind of metadata are removed from a JPEG', () => {
  const dirty = phoneJpeg();
  assert.deepEqual(
    jpegMetadata(dirty).map((m) => m.tag),
    ['Exif', 'http://ns.adobe.com/xap/1.0/', 'ICC_PROFILE', 'MPF', 'Photoshop 3.0', 'JFXX', 'comment', 'trailing data'],
  );
  for (const text of ['Exif', SECRET, 'GPSLatitude', 'back garden', 'thumbnail', 'taken at home', 'ftypmp4']) assert.ok(has(dirty, text), text);

  const clean = stripJpegMetadata(dirty);
  assert.deepEqual(jpegMetadata(clean), []);
  for (const text of ['Exif', SECRET, 'GPS', 'xmpmeta', 'ICC_PROFILE', 'MPF', 'Photoshop', 'back garden', 'JFXX', 'thumbnail', 'taken at home', 'ftypmp4'])
    assert.ok(!has(clean, text), text);
  // The GPS IFD tag (0x8825) and the latitude's raw bytes are gone as well.
  assert.ok(!Buffer.from(clean).includes(Buffer.from([0x25, 0x88, 4, 0])));
  assert.ok(!Buffer.from(clean).includes(Buffer.from([51, 0, 0, 0, 1, 0, 0, 0, 30, 0, 0, 0])));
  // No APP1–APP15 and no comment segment remains: only what decodes the pixels.
  assert.deepEqual(
    jpegSegments(clean).map((s) => s.marker),
    [0xe0, 0xdb, 0xc0, 0xc4],
  );
  // The picture itself is untouched, from the first table to the end marker.
  const from = (bytes) => Buffer.from(bytes).subarray(Buffer.from(bytes).indexOf(Buffer.from([0xff, 0xdb])));
  assert.deepEqual(from(clean), from(dirty).subarray(0, from(clean).length));
  assert.deepEqual([...clean.slice(-2)], [0xff, 0xd9]);
  // Stripping twice changes nothing, and a clean file passes through whole.
  assert.deepEqual(stripJpegMetadata(clean), clean);
  assert.throws(() => jpegSegments(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), /Not a JPEG/);
});

test('the encoder refuses to hand back an image with metadata in it', () => {
  const source = file('social/share-image.js'),
    encode = source.slice(source.indexOf('export async function encodeClean'), source.indexOf('async function decode'));
  // The one way out of encodeClean is through the strip and the check.
  assert.match(encode, /stripJpegMetadata\(/);
  assert.match(encode, /if \(left\.length\) throw/);
  assert.equal(encode.split('return {').length, 2);
  // Photos only ever reach a post as canvas pixels: the file's bytes are never uploaded or shared.
  const sheet = file('social/share-sheet.js');
  assert.match(sheet, /state\.photo = await photoCanvas\(chosen\)/);
  assert.equal(sheet.split('encodeClean(').length, 2);
  assert.ok(!/blob:\s*chosen|\[chosen\]|files\[0\]\]/.test(sheet));
});

// ---- The card ----

const unit = (v) => v.map((t) => t / Math.hypot(...v));
const at = (az, alt) => levelAxes(az, alt).forward;
function fakeSky(overrides = {}) {
  const list = [
    { id: 1, m: -1.44, b: 0, name: 'Sirius', e: at(160, 22) },
    { id: 2, m: 1.7, b: -0.2, name: 'Alnitak', e: at(176, 38) },
    { id: 3, m: 1.7, b: -0.2, name: 'Alnilam', e: at(178, 39.5) },
    { id: 4, m: 2.2, b: -0.2, name: 'Mintaka', e: at(180, 41) },
    { id: 5, m: 0.4, b: 1.8, name: 'Betelgeuse', e: at(170, 47) },
    { id: 6, m: 5.5, b: 0.6, name: 'HIP 6', e: at(175, 30) },
    { id: 7, m: 0.9, b: 1.5, name: 'Aldebaran', e: at(200, 55) },
    { id: 8, m: 3, b: 0, name: 'Under', e: at(180, -20) },
  ];
  const byId = new Map(list.map((s) => [s.id, s]));
  return {
    chart: true,
    time: Date.UTC(2026, 11, 19, 21, 40),
    zone: 0,
    place: 'London',
    south: false,
    pose: levelAxes(180, 32),
    zoom: 1,
    mag: 6.2,
    stars: list,
    star: (id) => byId.get(id),
    patterns: [['Belt', [2, 3, 4]], ['Sunk', [4, 8]]],
    pole: at(180, -51),
    at: (ra, dec) => at(ra, Math.abs(dec)),
    tour: {
      time: Date.UTC(2026, 11, 19, 21, 38),
      place: 'London',
      total: 3,
      stops: [
        { key: 'belt', name: 'Orion’s Belt', led: false, trace: [[2, 3, 4]], ids: [2, 3, 4], seen: true },
        { key: 'sirius', name: 'Sirius', after: 'belt', led: true, path: [4, 2, 1], ids: [1], seen: true },
        { key: 'aldebaran', name: 'Aldebaran', after: 'belt', led: true, path: [2, 4, 7], ids: [7], seen: false },
      ],
    },
    ...overrides,
  };
}
// Stands in for a canvas context and writes down every piece of text drawn.
function fakeContext() {
  const texts = [],
    gradient = { addColorStop() {} };
  const g = new Proxy(
    { texts, letterSpacing: '0px' },
    {
      get(target, key) {
        if (key in target) return target[key];
        if (key === 'measureText') return (text) => ({ width: String(text).length * 12 });
        if (/^create.*Gradient$/.test(key)) return () => gradient;
        if (key === 'fillText' || key === 'strokeText') return (text) => texts.push(String(text));
        return () => {};
      },
      set: (target, key, value) => ((target[key] = value), true),
    },
  );
  return g;
}
const NOW = Date.UTC(2026, 11, 19, 21, 45);

test('a tour card is summarised from what was found', () => {
  const summary = summarise(fakeSky(), 'tour', { now: NOW });
  assert.equal(summary.kind, 'tour');
  assert.equal(summary.date, 'Sat 19 Dec 2026');
  assert.equal(summary.clock, '21:40');
  assert.equal(summary.tonight, true);
  assert.equal(summary.place, null); // off unless asked for
  assert.deepEqual(summary.found, [
    { key: 'belt', name: 'Orion’s Belt' },
    { key: 'sirius', name: 'Sirius', from: 'Orion’s Belt' },
  ]);
  assert.equal(summary.total, 3);
  assert.ok(summary.moon.name && summary.moon.lit >= 0 && summary.moon.lit <= 100);
  assert.equal(suggestText(summary), 'Found Sirius from Orion’s Belt tonight 🌟');
  assert.equal(summarise(fakeSky(), 'tour', { place: true, now: NOW }).place, 'London');
  for (const place of ['My location', 'Custom']) assert.equal(summarise(fakeSky({ place }), 'view', { place: true }).place, null);
  // The clock follows the place's own offset.
  assert.equal(summarise(fakeSky({ zone: 3.5 }), 'view').clock, '01:10');
  assert.equal(summarise(fakeSky({ zone: 3.5 }), 'view').date, 'Sun 20 Dec 2026');
});

test('there is no tour card without a find, or for another place or evening', () => {
  const sky = fakeSky();
  assert.ok(sharedTour(sky));
  assert.equal(sharedTour({ ...sky, tour: null }), null);
  assert.equal(sharedTour({ ...sky, tour: { ...sky.tour, stops: sky.tour.stops.map((s) => ({ ...s, seen: false })) } }), null);
  assert.equal(sharedTour({ ...sky, place: 'Tokyo' }), null);
  assert.equal(sharedTour({ ...sky, time: sky.time + 5 * 3600000 }), null);
  assert.equal(summarise({ ...sky, tour: null }, 'tour').kind, 'view');
});

test('a tour card frames what was found and its text carries no coordinates', () => {
  for (const shape of Object.values(SHAPES)) {
    const sky = fakeSky(),
      summary = summarise(sky, 'tour', { place: true, now: NOW }),
      g = fakeContext(),
      view = frame(sky, summary, shape),
      report = drawCard(g, sky, summary, shape);
    // Everything found sits inside the card, above the footer.
    for (const id of [1, 2, 3, 4]) {
      const v = sky.star(id).e,
        depth = 1 + v.reduce((sum, t, i) => sum + t * view.pose.forward[i], 0),
        x = view.cx + ((2 * view.F) / depth) * v.reduce((sum, t, i) => sum + t * view.pose.right[i], 0),
        y = view.cy - ((2 * view.F) / depth) * v.reduce((sum, t, i) => sum + t * view.pose.up[i], 0);
      assert.ok(x > 40 && x < shape.width - 40 && y > 40 && y < shape.height - shape.footer, `star ${id} at ${x},${y}`);
    }
    assert.deepEqual(report.highlighted, ['Orion’s Belt', 'Sirius']);
    assert.deepEqual(report.hops, [['Orion’s Belt', 'Sirius']]);
    assert.equal(summary.facing, 'south');
    for (const text of ['TONIGHT’S TOUR · 2 OF 3 FOUND', 'Orion’s Belt and Sirius', 'Sat 19 Dec 2026 · 21:40 · London', 'Nightsky', 'Orion’s Belt', 'Sirius', '1', '2'])
      assert.ok(g.texts.includes(text), text + ' in ' + JSON.stringify(g.texts));
    assert.ok(g.texts.some((t) => /% lit$/.test(t)));
    // A stop that was not found is not presented as one.
    assert.ok(!report.highlighted.includes('Aldebaran'));
    // Nothing drawn looks like a latitude or longitude.
    for (const text of g.texts) assert.ok(!/\d+\.\d+|°|\b(lat|lon|latitude|longitude)\b/i.test(text), text);

    const alt = describe(summary, report);
    assert.match(alt, /^A star chart from Nightsky: the sky on Sat 19 Dec 2026 at 21:40 from London, looking south\./);
    assert.match(alt, /Highlighted in gold from a sky tour: Orion’s Belt and Sirius\./);
    assert.match(alt, /A dotted arrow leads from Orion’s Belt to Sirius\./);
    assert.match(alt, /Caption: “Tonight’s tour · 2 of 3 found\. Orion’s Belt and Sirius\. .*% lit\.”$/);
    assert.ok(!/\d+\.\d+|°/.test(alt), alt);
    assert.ok(countGraphemes(alt) < 1000);
  }
});

test('a view card keeps the chart’s own view and leaves the place out by default', () => {
  const sky = fakeSky({ tour: null }),
    summary = summarise(sky, 'view', { now: NOW }),
    g = fakeContext(),
    report = drawCard(g, sky, summary, SHAPES.portrait);
  assert.equal(frame(sky, summary, SHAPES.portrait).pose, sky.pose);
  assert.deepEqual(report.patterns, ['Belt']); // 'Sunk' has a star below the horizon
  assert.deepEqual(report.highlighted, []);
  assert.ok(report.horizon);
  assert.ok(g.texts.includes('LOOKING SOUTH'));
  assert.ok(g.texts.includes('Sat 19 Dec 2026 · 21:40'));
  assert.ok(g.texts.includes('S'));
  assert.ok(!g.texts.some((t) => t.includes('London')));
  assert.ok(!g.texts.includes('HIP 6') && !g.texts.includes('Under'));
  const alt = describe(summary, report);
  assert.match(alt, /Outlined: Belt\./);
  assert.match(alt, /Bright stars named: .*Sirius/);
  assert.match(alt, /The horizon runs along the bottom\./);
  assert.ok(!alt.includes('London') && !alt.includes('tour'));
  assert.equal(suggestText(summary), 'Belt tonight, looking south ✨');
});

// ---- Wiring ----

test('sharing is lazy, cached for offline use and hooked into the app in three small places', () => {
  const html = file('index.html'),
    worker = file('sw.js'),
    modules = ['share', 'share-sheet', 'share-card', 'share-image', 'share-post'];
  for (const module of modules) {
    assert.ok(worker.includes(`'social/${module}.js'`), module);
    assert.ok(!file(`social/${module}.js`).includes('vendor/atproto.js'), module);
  }
  assert.match(file('social/index.js'), /const FEATURES = \[[^\]]*'\.\/share\.js'/);
  // The part loaded at start-up pulls in nothing heavy.
  const entry = file('social/share.js');
  assert.deepEqual([...entry.matchAll(/^import .* from '(.*)';$/gm)].map((m) => m[1]), ['./config.js']);
  assert.match(entry, /await import\('\.\/share-sheet\.js'\)/);
  // The app never draws a card itself and never names these modules.
  assert.ok(!/share-(card|sheet|image|post)/.test(html));
  assert.ok(html.includes("nightsky.share('tour')"));
  assert.ok(html.includes("ui.row({ id: 'share', icon: 'share', title: 'Share'"));
  // The snapshot handed to the card has no coordinates in it.
  const snapshot = html.slice(html.indexOf('  snapshot() {'), html.indexOf('  tourShot() {'));
  assert.ok(snapshot.length > 200);
  // The hook has one `sky`: a function for the card, carrying the events helpers.
  assert.equal(html.split(/^  sky[:(]/m).length, 2);
  assert.ok(html.includes('sky: Object.assign(() => nightsky.snapshot(), {'));
  assert.ok(!/\b(lat|lon|latitude|longitude)\s*[:,]/.test(snapshot.replace(/const lat = [^,]+,/, '')));
  assert.ok(!/place\[[12]\]\s*[,}]/.test(snapshot.replace('place: place[0],', '')));
  // No new OAuth scope was needed.
  assert.match(SCOPE, /repo:app\.bsky\.feed\.post\?action=create/);
  assert.match(SCOPE, /blob:image\/\*/);
});
