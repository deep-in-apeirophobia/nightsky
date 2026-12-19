// Increment the version whenever the bundled HTML, manifest or icons change.
const PREFIX = 'nightsky-' + self.registration.scope + '-';
const CACHE = PREFIX + 'v11';
const home = self.registration.scope;
const assets = [
  './', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'maskable.png', 'apple-touch-icon.png',
  // The stargazing log and the account page, which also work offline.
  'social/index.js', 'social/store.js', 'social/tid.js', 'social/moon.js', 'social/config.js',
  'social/auth.js', 'social/sync.js', 'social/account.js', 'social/erase.js',
  // Features.
  'social/moonlog.js', 'social/moon-ui.js',
  'social/achievements.js', 'social/achievements-ui.js', 'social/badges.js', 'social/streak.js',
  // Stargazing events.
  'social/events.js', 'social/events-core.js', 'social/events-ui.js',
  // Sharing: cards, photos and posts.
  'social/share.js', 'social/share-sheet.js', 'social/share-card.js', 'social/share-image.js', 'social/share-post.js',
].map(file => new URL(file, home).href);
// Only fetched once someone signs in, so kept on first use instead of at install.
const lazy = ['vendor/atproto.js'].map(file => new URL(file, home).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(assets.map(async url => {
      const response = await fetch(url, {cache:'reload', credentials:'same-origin', redirect:'error'});
      if (!response.ok) throw new Error('Failed to cache ' + url);
      if (url === home && !(await response.clone().text()).includes('name="nightsky-app"')) {
        throw new Error('Expected the Nightsky app shell');
      }
      if (url.endsWith('.png') && !response.headers.get('Content-Type')?.startsWith('image/png')) {
        throw new Error('Expected a PNG');
      }
      if (url.endsWith('webmanifest')) await response.clone().json();
      await cache.put(url, response);
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.hash = '';
  url.search = '';
  const key = url.href === new URL('index.html', home).href ? home : url.href;
  if (lazy.includes(key)) {
    event.respondWith(caches.open(CACHE).then(async cache => {
      const kept = await cache.match(key);
      if (kept) return kept;
      const response = await fetch(event.request);
      if (response.ok) await cache.put(key, response.clone());
      return response;
    }));
    return;
  }
  if (!assets.includes(key)) return;
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(key)) || fetch(event.request)));
});
self.addEventListener('message', event => {
  if (event.data !== 'check-offline' || !event.ports[0]) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const files = await Promise.all(assets.map(url => cache.match(url)));
    event.ports[0].postMessage(files.every(Boolean));
  })());
});
