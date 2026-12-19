// Drives the real app in a headless browser at phone size and checks sharing
// end to end: the tour card, the view card, a photo with EXIF and GPS going
// in and none coming out, the logged-out paths, and posting against a fake
// agent. It never talks to Bluesky: every request off localhost is blocked.
//
//   go run . &
//   PLAYWRIGHT=/path/to/node_modules/playwright-core CHROMIUM=/path/to/chromium \
//     node test/browser/share.mjs [folder for sample cards and screenshots]
//
// Not part of `node --test test/*.test.mjs`, which needs no browser.

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core');
const ORIGIN = process.env.NIGHTSKY || 'http://127.0.0.1:8080';
const out = resolve(process.argv[2] || 'docs/share-cards');
const shots = process.env.SHOTS ? resolve(process.env.SHOTS) : null;
mkdirSync(out, { recursive: true });
if (shots) mkdirSync(shots, { recursive: true });

const SECRET = 'SECRET-GPS-51.5074N-0.1278W';
// Stands in for social/auth.js when "signed in": an agent that records calls.
const FAKE_AUTH = `
const account = { did: 'did:plc:fakefakefake', handle: 'tester.test', scope: 'atproto repo:app.bsky.feed.post?action=create blob:image/*' };
window.fakeCalls = [];
const agent = { assertDid: account.did, com: { atproto: { repo: {
  async uploadBlob(blob, options) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    window.fakeCalls.push({ call: 'uploadBlob', size: bytes.length, type: blob.type, encoding: options.encoding, head: [...bytes.slice(0, 3)] });
    return { data: { blob: { $type: 'blob', ref: { $link: 'bafkreifake' }, mimeType: blob.type, size: bytes.length } } };
  },
  async createRecord(input) {
    window.fakeCalls.push({ call: 'createRecord', input: JSON.parse(JSON.stringify(input)) });
    return { data: { uri: 'at://' + input.repo + '/' + input.collection + '/3lfakepost222', cid: 'bafyfake' } };
  },
} } } };
export const getAccount = () => account;
export const getAgent = async () => agent;
export const isCallback = () => false;
export const restore = async () => ({ session: null, state: null, error: null });
export const loginAvailable = () => true;
export const login = async () => {};
export const logout = async () => {};
`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const results = [];
const ok = (name, detail = '') => (results.push(name), console.log('ok  ', name, detail));

async function open({ signedIn = false, hash = '' } = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    acceptDownloads: true,
    geolocation: { latitude: 51.5, longitude: -0.12 },
    permissions: ['geolocation'],
    timezoneId: 'Europe/London',
  });
  const page = await context.newPage(),
    outside = [],
    loaded = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (!url.startsWith(ORIGIN) && !url.startsWith('blob:') && !url.startsWith('data:')) {
      outside.push(url);
      return route.abort();
    }
    if (url.includes('/social/')) loaded.push(url.split('/social/')[1]);
    if (signedIn && url.endsWith('/social/auth.js')) return route.fulfill({ contentType: 'text/javascript', body: FAKE_AUTH });
    return route.continue();
  });
  page.on('pageerror', (error) => assert.fail('page error: ' + error.message));
  // A winter evening, so the tour has Orion and Sirius to find.
  await page.clock.install({ time: new Date('2026-12-19T22:30:00Z') });
  await page.goto(ORIGIN + '/' + hash);
  await page.waitForTimeout(400);
  return { context, page, outside, loaded };
}
const shot = async (page, name) => shots && page.screenshot({ path: join(shots, name + '.png') });
// The JPEG the sheet is showing, with what the app's own checker finds in it.
async function current(page) {
  await page.waitForSelector('.ns-share[aria-busy=true]', { state: 'detached' }).catch(() => {});
  await page.waitForSelector('.ns-share-preview img');
  return page.evaluate(async () => {
    const img = document.querySelector('.ns-share-preview img'),
      bytes = new Uint8Array(await (await fetch(img.src)).arrayBuffer()),
      { jpegMetadata, jpegSegments } = await import('/social/share-image.js');
    await img.decode();
    return {
      bytes: [...bytes],
      width: img.naturalWidth,
      height: img.naturalHeight,
      alt: img.alt,
      metadata: jpegMetadata(bytes),
      markers: jpegSegments(bytes).map((s) => s.marker.toString(16)),
    };
  });
}
function clean(image, name) {
  assert.deepEqual(image.metadata, [], name + ' metadata');
  assert.ok(!image.markers.some((m) => m === 'e1' || m === 'fe'), name + ' markers ' + image.markers);
  assert.ok(!Buffer.from(image.bytes).includes('Exif'), name + ' has Exif');
  assert.ok(image.bytes.length < 950_000, name + ' is ' + image.bytes.length + ' bytes');
}
const save = (image, name) => writeFileSync(join(out, name), Buffer.from(image.bytes));

// ---- Logged out: first screen, a tour, its card ----
{
  const { context, page, outside, loaded } = await open();
  await page.waitForTimeout(2500); // the social modules load a second after the first event
  assert.equal(await page.locator('.ns-share, #tourShare').count(), 0);
  assert.equal(await page.locator('#share').isVisible(), false);
  assert.ok(loaded.includes('share.js'), 'share.js is a feature');
  assert.ok(!loaded.some((f) => /share-(sheet|card|image|post)/.test(f)), 'heavy share modules loaded early: ' + loaded);
  ok('nothing about sharing on first open; only share.js is loaded', loaded.join(' '));
  await shot(page, '01-first-open');

  await page.evaluate(() => (location.hash = '#tour'));
  await page.click('#tourTouch');
  await page.waitForSelector('#tourNext');
  await page.waitForTimeout(600);
  let stops = 0;
  const names = [];
  while (await page.locator('#tourNext').count()) {
    names.push(await page.locator('#tour h2').innerText());
    await page.click('#tourNext');
    await page.waitForTimeout(250);
    if (++stops > 12) break;
  }
  await page.waitForSelector('#tourShare');
  ok('the tour ends with a quiet Share button', names.join(', '));
  await shot(page, '02-tour-complete');
  assert.equal(await page.locator('#tourShare').evaluate((el) => el.classList.contains('primary')), false);

  await page.click('#tourShare');
  let image = await current(page);
  assert.deepEqual([image.width, image.height], [1200, 1500]);
  clean(image, 'tour portrait');
  save(image, 'tour-portrait.jpg');
  ok('tour card, tall', `${image.bytes.length} bytes · ${image.alt}`);
  await shot(page, '03-sheet-tour');
  assert.ok(loaded.includes('share-card.js') && loaded.includes('share-image.js'));
  assert.ok(!loaded.includes('auth.js') || !outside.length);

  // Logged out: save and the system sheet, no Bluesky button, one quiet link.
  assert.equal(await page.locator('#nsSharePost').count(), 0);
  assert.equal(await page.locator('#nsShareAlt').count(), 0);
  assert.equal(await page.locator('.ns-share-quiet').innerText(), 'Post to Bluesky…');
  const text = await page.locator('#nsShareText').inputValue();
  assert.match(text, /^Found .+ 🌟$/u);
  assert.match(await page.locator('.ns-share-count').innerText(), /^\d+ \/ 300$/);
  ok('logged out: Save image and a quiet "Post to Bluesky…" only', text);

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#nsShareSave')]);
  assert.match(download.suggestedFilename(), /^nightsky-\d{4}-\d\d-\d\d\.jpg$/);
  ok('Save image downloads the JPEG', download.suggestedFilename());

  await page.click('[data-shape=landscape]');
  await page.waitForFunction(() => document.querySelector('.ns-share-preview img')?.naturalWidth === 1600);
  image = await current(page);
  assert.deepEqual([image.width, image.height], [1600, 900]);
  clean(image, 'tour landscape');
  save(image, 'tour-landscape.jpg');
  ok('tour card, wide', image.bytes.length + ' bytes');

  // The place name is offered only for a named place; a device location has none.
  assert.equal(await page.locator('[data-toggle=place]').count(), 0);
  ok('no place option for an unnamed device location');

  // A share event was logged on the device, with no coordinates in it.
  const events = await page.evaluate(async () => (await (await (await import('/social/index.js')).getStore()).byType('share')));
  assert.equal(events.length, 1);
  assert.deepEqual([events[0].kind, events[0].via], ['tour', 'save']);
  assert.ok(!JSON.stringify(events).match(/51\.5|-0\.12|lat|lon/));
  ok('a share event is logged locally', JSON.stringify({ kind: events[0].kind, via: events[0].via }));

  // The quiet link goes to the Account panel, which has the Sharing section.
  await page.click('.ns-share-quiet');
  await page.waitForSelector('#accountRoot');
  await page.waitForSelector('#accountSection-sharing .ns-share-settings');
  assert.equal(await page.locator('#accountSection-sharing [data-pref=link]').isChecked(), true);
  assert.equal(await page.locator('#accountSection-sharing [data-pref=place]').isChecked(), false);
  await page.locator('#accountSection-sharing').scrollIntoViewIfNeeded();
  await shot(page, '04-account-sharing');
  ok('Account panel has a Sharing section: link on, place name off');

  // From the menu, in the chart: "Share this view".
  await page.click('#close');
  await page.click('#tourDone');
  await page.click('#menu');
  assert.equal(await page.locator('#share').isVisible(), true);
  await shot(page, '05-menu');
  await page.click('#share');
  await page.waitForSelector('.ns-share-tabs [data-source=view]');
  await page.click('[data-source=view]');
  await page.click('[data-shape=portrait]');
  await page.waitForFunction(() => document.querySelector('.ns-share-preview img')?.naturalWidth === 1200);
  await page.waitForTimeout(300);
  image = await current(page);
  clean(image, 'view portrait');
  save(image, 'view-portrait.jpg');
  ok('view card from the menu', `${image.bytes.length} bytes · ${image.alt}`);
  await shot(page, '06-sheet-view');
  assert.deepEqual(outside, [], 'requests off localhost');
  ok('no request left localhost while logged out');
  await context.close();
}

// ---- A named place, opted in ----
{
  const { context, page } = await open({ hash: '#sky' });
  await page.evaluate(() => localStorage.setItem('nightsky.social.share.place', 'true'));
  await page.click('#menu');
  await page.click('#share');
  let image = await current(page);
  const label = await page.locator('label:has([data-toggle=place])').innerText();
  assert.match(label, /^Show “.+” on the card$/);
  assert.equal(await page.locator('[data-toggle=place]').isChecked(), true);
  save(image, 'view-with-place.jpg');
  ok('a named place can be shown when asked for', label);
  await context.close();
}

// ---- A photo: EXIF and GPS in, none out ----
{
  const { context, page } = await open({ hash: '#sky' });
  // A 4000×3000 noisy photo, turned on its side by EXIF, carrying a GPS position.
  const photo = await page.evaluate(async (secret) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 4000, height: 3000 }),
      g = canvas.getContext('2d'),
      sky = g.createLinearGradient(0, 0, 4000, 0);
    sky.addColorStop(0, '#02030a');
    sky.addColorStop(1, '#27314f');
    g.fillStyle = sky;
    g.fillRect(0, 0, 4000, 3000);
    const noise = g.getImageData(0, 0, 4000, 3000);
    for (let i = 0; i < noise.data.length; i += 4) {
      const n = (Math.random() * 46) | 0;
      noise.data[i] += n;
      noise.data[i + 1] += n;
      noise.data[i + 2] += n + ((Math.random() * 20) | 0);
    }
    g.putImageData(noise, 0, 0);
    g.fillStyle = '#fff';
    for (let i = 0; i < 400; i++) g.fillRect(Math.random() * 4000, Math.random() * 3000, 5, 5);
    // A red corner at the sensor's top-left, to see which way up it ends.
    g.fillStyle = '#f00';
    g.fillRect(0, 0, 600, 600);
    const jpeg = new Uint8Array(await (await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.95))).arrayBuffer());
    const text = [...new TextEncoder().encode(secret)];
    // IFD0: Orientation = 6 (turn right to view), and a pointer to a GPS IFD.
    const tiff = [
      0x49, 0x49, 0x2a, 0, 8, 0, 0, 0,
      2, 0,
      0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0,
      0x25, 0x88, 4, 0, 1, 0, 0, 0, 38, 0, 0, 0,
      0, 0, 0, 0,
      1, 0,
      1, 0, 2, 0, 2, 0, 0, 0, 0x4e, 0, 0, 0,
      0, 0, 0, 0,
      ...text,
    ];
    const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff],
      length = body.length + 2,
      out = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 255, ...body, ...jpeg.slice(2)]);
    const { jpegMetadata } = await import('/social/share-image.js');
    return { bytes: [...out], metadata: jpegMetadata(out).map((m) => m.tag) };
  }, SECRET);
  assert.ok(photo.metadata.includes('Exif'));
  assert.ok(Buffer.from(photo.bytes).includes(SECRET));
  assert.ok(photo.bytes.length > 2_000_000, 'the test photo is over the blob limit: ' + photo.bytes.length);

  await page.click('#menu');
  await page.click('#share');
  await page.click('[data-source=photo]');
  assert.equal(await page.locator('.ns-share-file').getAttribute('accept'), 'image/*');
  assert.equal(await page.locator('#nsShareSave').isDisabled(), true);
  await shot(page, '07-photo-empty');
  await page.setInputFiles('.ns-share-file', { name: 'IMG_0042.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo.bytes) });
  let image = await current(page);
  clean(image, 'photo');
  assert.ok(!Buffer.from(image.bytes).includes(SECRET), 'the GPS text survived');
  assert.ok(!Buffer.from(image.bytes).includes('GPS'));
  // Turned upright as the EXIF said, then the tag itself dropped.
  assert.deepEqual([image.width, image.height], [1500, 2000]);
  const corner = await page.evaluate(async () => {
    const img = document.querySelector('.ns-share-preview img'),
      canvas = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight }),
      g = canvas.getContext('2d');
    g.drawImage(img, 0, 0);
    const red = ([r, gr, b]) => r > 180 && gr < 90 && b < 90;
    return { topRight: red(g.getImageData(canvas.width - 40, 40, 1, 1).data), topLeft: red(g.getImageData(40, 40, 1, 1).data) };
  });
  assert.deepEqual(corner, { topRight: true, topLeft: false });
  ok('photo: 4000×3000 with EXIF + GPS in → upright 1500×2000, no metadata', `${photo.bytes.length} → ${image.bytes.length} bytes`);

  await page.check('[data-toggle=caption]');
  await page.fill('[data-field=captionText]', 'Sirius · Orion’s Belt');
  await page.locator('[data-field=captionText]').dispatchEvent('change');
  await page.waitForTimeout(500);
  image = await current(page);
  clean(image, 'photo with caption');
  await shot(page, '08-photo-caption');
  ok('photo with a caption strip', image.bytes.length + ' bytes');

  // A calmer stand-in photo, only to keep a small sample of the caption strip.
  const calm = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1600, height: 1200 }),
      g = canvas.getContext('2d'),
      sky = g.createLinearGradient(0, 0, 0, 1200);
    sky.addColorStop(0, '#02040c');
    sky.addColorStop(0.75, '#101a36');
    sky.addColorStop(1, '#2b2a3c');
    g.fillStyle = sky;
    g.fillRect(0, 0, 1600, 1200);
    g.fillStyle = '#fff';
    for (let i = 0, seed = 7; i < 500; i++) {
      const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
        r = 0.5 + next() * next() * 2.6;
      g.globalAlpha = 0.4 + next() * 0.6;
      g.beginPath();
      g.arc(next() * 1600, next() * 1050, r, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
    g.fillStyle = '#04050a';
    g.beginPath();
    g.moveTo(0, 1200);
    for (let x = 0; x <= 1600; x += 40) g.lineTo(x, 1080 - 60 * Math.sin(x / 190) - 30 * Math.sin(x / 67));
    g.lineTo(1600, 1200);
    g.fill();
    return [...new Uint8Array(await (await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.9))).arrayBuffer())];
  });
  await page.setInputFiles('.ns-share-file', { name: 'calm.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(calm) });
  await page.waitForFunction(() => document.querySelector('.ns-share-preview img')?.naturalWidth === 1600);
  image = await current(page);
  clean(image, 'sample photo');
  save(image, 'photo-with-caption.jpg');

  // The system share sheet gets the cleaned file, never the original.
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: (data) => data.files?.length === 1 });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => void (window.sharedData = data) });
    document.querySelector('[data-source=photo]').click();
  });
  await page.waitForSelector('#nsShareSend:not([disabled])');
  await page.click('#nsShareSend');
  await page.waitForFunction(() => window.sharedData);
  const shared = await page.evaluate(async (secret) => {
    const got = window.sharedData,
      bytes = new Uint8Array(await got.files[0].arrayBuffer()),
      { jpegMetadata } = await import('/social/share-image.js');
    return { name: got.files[0].name, type: got.files[0].type, text: got.text, metadata: jpegMetadata(bytes), secret: new TextDecoder('latin1').decode(bytes).includes(secret) };
  }, SECRET);
  assert.deepEqual(shared.metadata, []);
  assert.equal(shared.secret, false);
  assert.equal(shared.type, 'image/jpeg');
  assert.match(shared.text, /nightsky\.atrin\.dev$/);
  ok('system share sheet receives the cleaned JPEG and the text', JSON.stringify(shared.text));
  await context.close();
}

// ---- Signed in (a fake agent): compose and post ----
{
  const { context, page, outside } = await open({ signedIn: true, hash: '#tour' });
  await page.click('#tourTouch');
  await page.waitForSelector('#tourNext');
  for (let i = 0; i < 12 && (await page.locator('#tourNext').count()); i++) {
    await page.click('#tourNext');
    await page.waitForTimeout(200);
  }
  await page.click('#tourShare');
  const image = await current(page);
  await page.waitForSelector('#nsSharePost');
  const alt = await page.locator('#nsShareAlt').inputValue();
  assert.equal(alt, image.alt);
  assert.match(alt, /^A star chart from Nightsky: the sky on Sat 19 Dec 2026 at 22:30, looking /);
  assert.ok(!/51\.5|0\.12|°/.test(alt));
  assert.equal(await page.locator('[data-field=language]').inputValue(), 'en');
  await shot(page, '09-compose-signed-in');
  await page.locator('#nsSharePost').scrollIntoViewIfNeeded();
  await shot(page, '10-compose-actions');

  // Too long, counted in graphemes; then empty alt text. Neither is sent.
  await page.fill('#nsShareText', '👨‍👩‍👧‍👦'.repeat(100));
  assert.equal(await page.locator('.ns-share-count').innerText(), '120 / 300');
  await page.fill('#nsShareText', 'ستاره 🌟'.repeat(50));
  assert.equal(await page.locator('.ns-share-count').innerText(), '370 / 300');
  await page.click('#nsSharePost');
  assert.match(await page.locator('.ns-share-note').innerText(), /70 characters too long/);
  await page.fill('#nsShareText', 'امشب شباهنگ را پیدا کردم 🌟');
  await page.fill('#nsShareAlt', '');
  await page.click('#nsSharePost');
  assert.match(await page.locator('.ns-share-note').innerText(), /description/);
  assert.equal((await page.evaluate(() => window.fakeCalls)).length, 0);
  ok('over-long text and missing alt text are refused before anything is sent');

  await page.fill('#nsShareAlt', alt);
  await page.fill('[data-field=language]', 'fa');
  await page.click('#nsSharePost');
  await page.waitForSelector('.ns-share-done a');
  const href = await page.locator('.ns-share-done a').getAttribute('href');
  assert.equal(href, 'https://bsky.app/profile/tester.test/post/3lfakepost222');
  await shot(page, '11-posted');
  const calls = await page.evaluate(() => window.fakeCalls);
  assert.deepEqual(calls.map((c) => c.call), ['uploadBlob', 'createRecord']);
  assert.deepEqual([calls[0].type, calls[0].encoding, calls[0].head], ['image/jpeg', 'image/jpeg', [255, 216, 255]]);
  assert.equal(calls[0].size, image.bytes.length);
  const { record, collection, repo } = calls[1].input;
  assert.equal(collection, 'app.bsky.feed.post');
  assert.equal(repo, 'did:plc:fakefakefake');
  assert.equal(record.text, 'امشب شباهنگ را پیدا کردم 🌟\n\nnightsky.atrin.dev');
  assert.deepEqual(record.facets[0].index, { byteStart: 51, byteEnd: 69 });
  assert.deepEqual(record.langs, ['fa']);
  assert.deepEqual(record.embed.images[0].aspectRatio, { width: 4, height: 5 });
  assert.equal(record.embed.images[0].alt, alt);
  assert.equal(record.embed.images[0].image.size, image.bytes.length);
  ok('posting: one uploadBlob, one createRecord, then a link to the post', href);

  const events = await page.evaluate(async () => (await (await (await import('/social/index.js')).getStore()).byType('share')));
  assert.deepEqual(
    events.map((e) => [e.kind, e.via, e.uri]),
    [['tour', 'bluesky', 'at://did:plc:fakefakefake/app.bsky.feed.post/3lfakepost222']],
  );
  ok('the post is logged as a share event');
  assert.deepEqual(outside, [], 'requests off localhost');
  await context.close();
}

await browser.close();
console.log(`\n${results.length} checks passed. Sample cards are in ${out}`);
