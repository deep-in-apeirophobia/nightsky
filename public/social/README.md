# Social layer

A stargazing log kept on the device, and an optional atproto account that syncs it and can post to Bluesky. The app works the same with none of this loaded. Nothing here shows on first open.

## Layout

| File | What it holds | Loads the OAuth library? |
| --- | --- | --- |
| `index.js` | Entry point. Everything a feature needs is exported from here. | no |
| `store.js` | The event log: schema, cleaning, backends, queries. | no |
| `moon.js` | Moon phase and position. No imports, runs in Node. | no |
| `tid.js` | atproto TIDs, used as event ids and record keys. | no |
| `config.js` | NSIDs, OAuth scopes, client metadata, `prefs`. | no |
| `auth.js` | OAuth login, session restore, `getAgent()`. | only when signing in or signed in |
| `sync.js` | Event ↔ record mapping, push and pull. | no |
| `account.js` | The Account panel. | no |
| `events.js` | Stargazing events: the Account section and the `#event=` link. Loads the two files below on first use. | no |
| `events-core.js` | Event and RSVP records, links, the `.ics` file, darkness and Moon for an event, public reads. Runs in Node. | no |
| `events-ui.js` | The event screens. | only when writing |
| `../vendor/atproto.js` | `BrowserOAuthClient`, `Agent`, `RichText`, bundled (1 MB). See `../vendor/README.md`. | |
| `../lexicons/` | `dev.atrin.nightsky.observation`, `dev.atrin.nightsky.badge`. | |
| `../client-metadata.json` | The production OAuth client. Must equal `CLIENT_METADATA` in `config.js`. | |

`index.html` has one small synchronous hook, `window.nightsky`, defined just before `usage.track('app opened')`. It queues events and imports `./social/index.js` about a second after the first event, so the modules never delay first paint.

```js
nightsky.log({ type, ...fields })  // record an event; safe to call any time
nightsky.load()                    // Promise of the index.js module
nightsky.account()                 // open the Account panel
nightsky.ui                        // { $, panel, btn, icon, closePanel } from the app
nightsky.sky                       // { cities, saved(), at(site, time), open(site, time) }, used by events
```

## Adding a feature

1. Write `public/social/<feature>.js` and import what you need from `./index.js`.
2. Add its path to `FEATURES` in `index.js`. It is imported once after start-up, and its `init(api)` export, if any, is called. `api` is `{ log, getStore, getAgent, getAccount, registerSection, openAccount, syncNow, ui }`.
3. Add the file to `assets` in `public/sw.js` and raise the cache version there, or it will not work offline.
4. Keep it out of the inline script. If the app must tell you something, add a `nightsky.log()` call there and listen for it.

Features must work logged out. Show nothing until the person opens something of yours.

## Events

The app calls `nightsky.log()`; modules call `log()` from `index.js`, which resolves to the stored event. Every stored event has:

| Field | Meaning |
| --- | --- |
| `id` | TID. Unique, sortable by time, and the record key on the PDS. |
| `v` | Schema version, `1`. |
| `type` | See below. |
| `at` | Epoch milliseconds. |
| `tz` | Minutes east of UTC on the device at that moment. |
| `night` | `'YYYY-MM-DD'`: the local date the evening began. A night runs noon to noon, so 1 am belongs to the day before. |
| `synced` | `0`, or `1` once on the PDS. |

Built-in types, with where the app logs them. Other fields passed for these types are dropped.

| `type` | Fields | Logged when |
| --- | --- | --- |
| `session` | `place?: { lat, lon }`, `moon` | The app opens, and again when it comes back to the front after 30 minutes. |
| `star` | `star?: integer`, `target?: string`, `name`, `context: 'challenge' \| 'tour' \| 'sky'`, `level?`, `hint: boolean`, `pointer: boolean`, `unaided: boolean` | A challenge target is found (`star` is the HIP number, negative for a point that is not a star, `hint` says a hint was showing), or "I see it" is pressed on a tour stop (`target` is the stop key such as `belt`, `pointer` says the phone was pointing the way). |
| `challenge` | `level` (from 1), `name`, `hints: integer`, `unaided: boolean` | A challenge is completed (`win()`). |
| `tourStart` | `stops` (planned), `pointer` | A tour begins. |
| `tourEnd` | `stops` (seen), `total`, `completed: boolean`, `pointer` | The last stop is passed (`completed: true`) or the tour is closed early. Once per tour. |
| `moon` | `moon`, `note?: string` | Nowhere yet. The app does not draw the Moon. The moon feature should call `log({ type: 'moon' })` from its own "I saw the Moon" control. |

- `unaided` is `!hint && !pointer` for a star and `hints === 0` for a challenge. Tour finds are also marked by `context: 'tour'`, since the tour says where to look.
- `moon` is `{ phase, lit, name }`, filled in by the store: degrees the Moon leads the Sun (0 new, 90 first quarter, 180 full, 270 last quarter), percent lit, and the phase in words.
- `place` is filled only from a location the person already saved in the app, rounded to 0.1° (about 11 km) and stored as strings. It stays on the device unless "Share approximate location" is on.
- Tapping a star on the live chart is not logged. The chart labels it, so it is a lookup, not a find.

You can log your own type (`/^[a-z][A-Za-z0-9]*$/`). Its fields are kept as given and synced like the rest, so use strings, booleans and whole numbers only: atproto records cannot hold floats, and `log()` rejects them. Never put coordinates in your own fields.

Each new event is also sent as a DOM event:

```js
window.addEventListener('nightsky:activity', (e) => {
  const event = e.detail;          // the stored event
  if (event.pulled) return;        // arrived from another device by sync; don't celebrate it
});
```

Other DOM events on `window`: `nightsky:auth` (detail: the account or `null`) and `nightsky:sync` (detail: `{ at, pushed, pulled, error }`).

## Store

```js
import { getStore, nightOf } from './index.js';
const store = await getStore();

await store.query({ type, night, since, until, synced, where })  // all optional; oldest first
await store.all()
await store.byType('star')                 // or an array of types; takes a filter as 2nd argument
await store.byNight('2026-12-19')
await store.tonight()
await store.nights({ type: 'session' })    // ['2026-12-18', '2026-12-19'], for streaks
await store.count({ type: 'star', where: (e) => e.unaided })
await store.latest({ type: 'moon' })       // newest match or null
await store.get(id)
await store.add({ type, ... })             // prefer log(), which also announces and syncs
await store.put(events)                    // raw upsert, no cleaning
await store.remove(ids); await store.clear()
nightOf(Date.now())                        // tonight's key
```

`type` is a string or array, `since` is inclusive and `until` exclusive (epoch ms), `synced` is a boolean. Storage is IndexedDB (`nightsky-social`, version 1, store `events` keyed by `id`), falling back to localStorage (`nightsky.social.events`), then memory. `store.backend` says which. For tests, `createStore(memoryBackend())` from `store.js` runs in Node.

Moon helpers are exported from `index.js` too: `moonAt(time)` gives `{ angle, illumination (0–1), index, name, waxing, age }`, `moonStamp(time)` the stored integer form, `nextPhase(time, angle)` the next Date the Moon reaches that angle. `moon.js` also has `moonEquatorial(time)` for `{ ra (hours), dec (degrees) }`.

## Account and records

```js
import { getAccount, getAgent, NSID } from './index.js';

getAccount()             // sync: { did, handle, scope } or null. Loads nothing. Use this to decide what to show.
const agent = await getAgent();   // @atproto/api Agent, or null when logged out, offline or the session is gone
if (!agent) return;

await agent.com.atproto.repo.putRecord({
  repo: agent.assertDid,
  collection: NSID.badge,
  rkey: 'first-light',                       // deterministic, so writing twice is harmless
  record: { $type: NSID.badge, badge: 'first-light', name: 'First light', createdAt: new Date().toISOString() },
});

// A Bluesky post with a photo.
const { data } = await agent.uploadBlob(file, { encoding: file.type });   // image/* only
await agent.post({
  text: 'Orion over the lake',
  embed: { $type: 'app.bsky.embed.images', images: [{ image: data.blob, alt: 'Orion above a lake' }] },
});
```

`getAgent()` fetches the 1 MB library the first time, so call it when you are about to write, not to check whether someone is signed in. `RichText` comes from `../vendor/atproto.js`; import it lazily.

The session is granted exactly this (`SCOPE` in `config.js`):

```
atproto
repo:dev.atrin.nightsky.observation      create, update, delete
repo:dev.atrin.nightsky.badge            create, update, delete
repo:community.lexicon.calendar.event    host a stargazing event
repo:community.lexicon.calendar.rsvp     reply to one
repo:app.bsky.feed.post?action=create    post, but not edit or delete posts
blob:image/*                             upload images
```

There is no `rpc:` scope, so authenticated calls to the Bluesky app view (`getProfile`, `getTimeline`, `RichText.detectFacets` with an agent) will be refused. Read public data from `https://public.api.bsky.app` without auth. A new collection needs a `repo:` scope in `config.js` and in `client-metadata.json` (a test compares them), and people already signed in must sign in again to get it. If a PDS rejects these scopes as `invalid_scope`, login retries with `atproto transition:generic`; `getAccount().scope` shows what was granted.

Sync turns each event into a `dev.atrin.nightsky.observation` record with `rkey` = `id`, `kind` = `type` and `createdAt` = `at`; the other fields are copied, except `place` unless location sharing is on. `syncNow()` pushes, then pulls records this device lacks. It runs after sign-in, on start-up, when the network returns, and five seconds after a new event. It resolves to `null` when logged out or when sync is off. Everything in an atproto repository is public: say so wherever you ask someone to sync or post.

Preferences live in `prefs` (`nightsky.social.*` in localStorage): `account`, `sync`, `shareLocation`, `lastSync`. Use your own keys for your feature: `prefs.get('streak.shown', false)`, `prefs.set(...)`.

## Stargazing events

Events are `community.lexicon.calendar.event` records and replies are `community.lexicon.calendar.rsvp` records, the shared calendar lexicons from [lexicon-community](https://github.com/lexicon-community/lexicon) that Smoke Signal and other apps use. Nightsky adds no fields and no record of its own, so an event made here is an ordinary event to them, and theirs open here. The schemas are copied into `test/fixtures/lexicons/` and the tests check every record built here against them.

- A shared link is `https://nightsky.atrin.dev/#event=<at:// address, URL-encoded>`. It opens logged out: the DID's document (plc.directory, or `/.well-known/did.json` for did:web) names the PDS, and `com.atproto.repo.getRecord` there returns the record.
- The lexicon has no field for "what to look for", and a place that is only a name fits neither location type (an address needs a country, a geo needs coordinates). Both are written into `description` as `Look for: …` and `Where: …` lines and split out again on reading.
- Coordinates are optional, chosen by the host in the form, never read from the device, and rounded to 0.1° before publishing.
- Darkness, the Moon and the tour for an event are not stored. They are worked out from its time and place wherever it is shown: `darkness()` and `moonFor()` in `events-core.js`, and `nightsky.sky.at()` in `index.html` for the tour stops and the preview disc.
- The reply count comes from the public backlink index at constellation.microcosm.blue. If it does not answer, the line is left out.
- The last eight events opened are kept whole in `prefs` (`events.recent`), so an invited guest can find theirs again and it opens offline.
- Hosting logs `{ type: 'eventHost', event }` and replying logs `{ type: 'eventRsvp', event, status }`, where `event` is the at:// address.

## A section in the Account panel

```js
import { registerSection } from './index.js';

registerSection({
  id: 'badges',                    // unique, letters and dashes
  title: 'Badges',                 // rendered as an <h3>
  order: 20,                       // lower first, default 100
  async render(el, { account }) {  // called every time the panel opens; account is null when logged out
    el.innerHTML = '<p>3 earned</p>';
  },
});
```

Register from your module's `init()`. Sections appear under the sign-in controls, logged in or not. The panel is `openAccount()` in `account.js`, opened by the `#account` button in the menu, by `nightsky.account()` and by the `#account` address shortcut.

## Login, for whoever touches it

- Production uses `https://nightsky.atrin.dev/client-metadata.json`. On localhost it uses atproto's loopback client and must run on `http://127.0.0.1:8080` (pressing Sign in on `localhost` moves you there). Any other host has login switched off.
- The authorization server answers in the query string (`?code=…&state=…&iss=…`), so `#guide`, `#tour` and `#sky` are untouched. `auth.js` removes the parameters once it has read them.
- Handles are resolved through `https://bsky.social`, which therefore sees the handle being signed in.
- Signing out revokes the session and forgets the account. The log on the device stays.

## Tests

`node --test test/*.test.mjs` covers the moon maths, TIDs, the store on the memory and localStorage backends, the record mapping, push and pull against a fake PDS, and that `client-metadata.json` matches `config.js`.
