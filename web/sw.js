// Keeps a copy of the app on the device, so it opens without a connection.
// The build stamps the version in (cmd/build), so every change reaches installed copies.
const VERSION = '{{version}}';
const PREFIX = `nightsky-${self.registration.scope}-`;
const CACHE = PREFIX + VERSION;
const home = self.registration.scope;
const assets = [
  './',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'maskable.png',
  'apple-touch-icon.png',
  'fonts/kalam.woff2',
  'fonts/caveat.woff2',
].map((file) => new URL(file, home).href);

// Checks that a response is the file we asked for, not a sign-in or error page in its place.
async function check(url, response) {
  if (!response.ok) throw new Error('Failed to cache ' + url);
  // While a new version rolls out, the old one may still answer. Keeping its page under this
  // version's name would hold the device back until the version after.
  if (url === home && !(await response.clone().text()).includes(`name="nightsky-app" content="${VERSION}"`))
    throw new Error('Expected this version of the app');
  if (url.endsWith('.png') && !response.headers.get('Content-Type')?.startsWith('image/png'))
    throw new Error('Expected a PNG');
  if (url.endsWith('webmanifest')) await response.clone().json();
}

async function install() {
  // Straight from web/, without a build, the app is under development: don't hold on to it.
  if (VERSION.startsWith('{')) throw new Error('Not built');
  const cache = await caches.open(CACHE);
  await Promise.all(
    assets.map(async (url) => {
      const response = await fetch(url, { cache: 'reload', credentials: 'same-origin', redirect: 'error' });
      await check(url, response);
      await cache.put(url, response);
    }),
  );
  await self.skipWaiting();
}

async function activate() {
  for (const key of await caches.keys())
    if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
}

async function fromCache(key, request) {
  const cache = await caches.open(CACHE);
  return (await cache.match(key)) || fetch(request);
}

async function answerOfflineCheck(port) {
  const cache = await caches.open(CACHE);
  const files = await Promise.all(assets.map((url) => cache.match(url)));
  port.postMessage(files.every(Boolean));
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.hash = '';
  url.search = '';
  const key = url.href === new URL('index.html', home).href ? home : url.href;
  if (assets.includes(key)) event.respondWith(fromCache(key, event.request));
});
self.addEventListener('message', (event) => {
  if (event.data === 'check-offline' && event.ports[0]) event.waitUntil(answerOfflineCheck(event.ports[0]));
});
